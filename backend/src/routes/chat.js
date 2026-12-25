import { Router } from 'express';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { buildSystemPrompt } from '../config/personalities.js';
import { requireAuth } from '../middleware/auth.js';
import { createAIProvider } from '../services/ai/providerFactory.js';
import { AIProviderError } from '../services/ai/baseProvider.js';
import { ensureActiveConfig, resolveProviderRuntime } from '../services/settingsService.js';
import { chatStreamSchema, parseBody } from '../utils/validation.js';
import { logger } from '../utils/logger.js';

const router = Router();
router.use(requireAuth);

function writeSSE(res, event, data) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function makeTitleFromMessage(text) {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Conversation';
  return cleaned.length > 56 ? `${cleaned.slice(0, 56).trim()}…` : cleaned;
}

router.post('/stream', async (req, res, next) => {
  const data = parseBody(chatStreamSchema, req, res);
  if (!data) return;

  if (!data.regenerate && (!data.message || !data.message.trim())) {
    return res.status(400).json({ error: 'Message content is required.' });
  }

  let abortController = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) {
      abortController.abort(new Error('CLIENT_ABORT'));
    }
  };
  res.on('close', handleClose);

  try {
    const config = await ensureActiveConfig(req.user.id);
    const runtime = resolveProviderRuntime(config);

    let conversation = null;
    if (data.conversationId) {
      conversation = await prisma.conversation.findFirst({
        where: { id: data.conversationId, userId: req.user.id },
      });
      if (!conversation) {
        res.off('close', handleClose);
        return res.status(404).json({ error: 'Conversation not found.' });
      }
    } else {
      conversation = await prisma.conversation.create({
        data: {
          userId: req.user.id,
          title: makeTitleFromMessage(data.message || 'New Conversation'),
          personalityMode: data.personalityMode || req.user.activePersonality || 'normal',
        },
      });
    }

    const activeMode = data.personalityMode || conversation.personalityMode || req.user.activePersonality;
    if (data.personalityMode && data.personalityMode !== conversation.personalityMode) {
      conversation = await prisma.conversation.update({
        where: { id: conversation.id },
        data: { personalityMode: data.personalityMode },
      });
    }

    let userMessage = null;
    if (data.regenerate) {
      // Remove the trailing assistant message if present so we regenerate cleanly
      const latest = await prisma.message.findFirst({
        where: { conversationId: conversation.id },
        orderBy: { createdAt: 'desc' },
      });
      if (latest && latest.role === 'assistant') {
        await prisma.message.delete({ where: { id: latest.id } });
      }
      userMessage = await prisma.message.findFirst({
        where: { conversationId: conversation.id, role: 'user' },
        orderBy: { createdAt: 'desc' },
      });
      if (!userMessage) {
        res.off('close', handleClose);
        return res.status(400).json({ error: 'No user message found to regenerate from.' });
      }
    } else {
      const existingCount = await prisma.message.count({
        where: { conversationId: conversation.id },
      });

      userMessage = await prisma.message.create({
        data: {
          conversationId: conversation.id,
          role: 'user',
          content: data.message.trim(),
          status: 'complete',
        },
      });

      if (existingCount === 0 && conversation.title === 'New Conversation') {
        conversation = await prisma.conversation.update({
          where: { id: conversation.id },
          data: { title: makeTitleFromMessage(data.message.trim()) },
        });
      }
    }

    // Load recent conversation context
    const recentDesc = await prisma.message.findMany({
      where: {
        conversationId: conversation.id,
        status: { not: 'error' },
      },
      orderBy: { createdAt: 'desc' },
      take: env.ai.maxContextMessages,
    });
    const history = recentDesc.reverse().map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));

    const systemPrompt = buildSystemPrompt({
      assistantName: req.user.assistantName,
      ownerName: req.user.ownerName,
      personalityMode: activeMode,
      responseStyle: req.user.responseStyle,
      customInstructions: runtime.systemInstructions,
    });

    const providerMessages = [{ role: 'system', content: systemPrompt }, ...history];

    // Switch response to ultra-low-latency SSE (disable Nagle buffering)
    req.socket?.setNoDelay?.(true);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    writeSSE(res, 'meta', {
      conversation,
      userMessage,
      provider: runtime.preset,
      model: runtime.model,
    });

    const provider = createAIProvider(runtime);
    let streamedText = '';

    try {
      const result = await provider.streamChat({
        messages: providerMessages,
        signal: abortController.signal,
        onToken: (delta) => {
          streamedText += delta;
          writeSSE(res, 'delta', { content: delta });
        },
      });

      const finalContent = result.content || streamedText;
      const status = result.aborted ? 'stopped' : 'complete';

      const assistantMessage = await prisma.message.create({
        data: {
          conversationId: conversation.id,
          role: 'assistant',
          content: finalContent || (result.aborted ? '[Generation stopped before output]' : ''),
          model: result.model || runtime.model,
          provider: runtime.preset,
          status,
          tokenUsageJson: result.usage ? JSON.stringify(result.usage) : null,
        },
      });

      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { updatedAt: new Date() },
      });

      writeSSE(res, 'done', {
        conversationId: conversation.id,
        assistantMessage,
        aborted: Boolean(result.aborted),
      });
    } catch (err) {
      const isAbort = err instanceof AIProviderError && err.code === 'ABORTED';
      const errMessage = err instanceof Error ? err.message : 'Unexpected AI provider error.';
      const errCode = err instanceof AIProviderError ? err.code : 'PROVIDER_ERROR';

      if (isAbort && streamedText) {
        const stoppedMsg = await prisma.message.create({
          data: {
            conversationId: conversation.id,
            role: 'assistant',
            content: streamedText,
            model: runtime.model,
            provider: runtime.preset,
            status: 'stopped',
          },
        });
        writeSSE(res, 'done', {
          conversationId: conversation.id,
          assistantMessage: stoppedMsg,
          aborted: true,
        });
      } else if (!isAbort) {
        logger.warn('AI chat stream failed', { code: errCode, message: errMessage });
        const errorMsg = await prisma.message.create({
          data: {
            conversationId: conversation.id,
            role: 'assistant',
            content: '',
            model: runtime.model,
            provider: runtime.preset,
            status: 'error',
            error: errMessage,
          },
        });
        writeSSE(res, 'error', {
          code: errCode,
          message: errMessage,
          assistantMessage: errorMsg,
          conversationId: conversation.id,
        });
      }
    }

    res.off('close', handleClose);
    res.end();
  } catch (err) {
    res.off('close', handleClose);
    if (!res.headersSent) {
      next(err);
    } else {
      writeSSE(res, 'error', { code: 'SERVER_ERROR', message: 'Unexpected server error.' });
      res.end();
    }
  }
});

export default router;

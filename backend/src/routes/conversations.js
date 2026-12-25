import { Router } from 'express';
import { prisma } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  createConversationSchema,
  parseBody,
  updateConversationSchema,
  updateMessageSchema,
} from '../utils/validation.js';

const router = Router();
router.use(requireAuth);

router.get('/conversations', async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const where = {
      userId: req.user.id,
      archived: false,
      ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
    };

    const conversations = await prisma.conversation.findMany({
      where,
      orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }],
      include: {
        _count: { select: { messages: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { content: true, role: true, createdAt: true },
        },
      },
    });

    res.json({
      conversations: conversations.map((c) => ({
        id: c.id,
        title: c.title,
        personalityMode: c.personalityMode,
        pinned: c.pinned,
        archived: c.archived,
        messageCount: c._count.messages,
        lastMessagePreview: c.messages[0]?.content?.slice(0, 120) || '',
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/conversations', async (req, res, next) => {
  try {
    const data = parseBody(createConversationSchema, req, res);
    if (!data) return;

    const conversation = await prisma.conversation.create({
      data: {
        userId: req.user.id,
        title: data.title || 'New Conversation',
        personalityMode: data.personalityMode || req.user.activePersonality || 'normal',
      },
    });

    res.status(201).json({ conversation });
  } catch (err) {
    next(err);
  }
});

router.get('/conversations/:id', async (req, res, next) => {
  try {
    const conversation = await prisma.conversation.findFirst({
      where: { id: req.params.id, userId: req.user.id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

router.patch('/conversations/:id', async (req, res, next) => {
  try {
    const data = parseBody(updateConversationSchema, req, res);
    if (!data) return;

    const existing = await prisma.conversation.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const conversation = await prisma.conversation.update({
      where: { id: existing.id },
      data,
    });

    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

router.delete('/conversations/:id', async (req, res, next) => {
  try {
    const existing = await prisma.conversation.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    await prisma.conversation.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.patch('/messages/:id', async (req, res, next) => {
  try {
    const data = parseBody(updateMessageSchema, req, res);
    if (!data) return;

    const message = await prisma.message.findUnique({
      where: { id: req.params.id },
      include: { conversation: true },
    });

    if (!message || message.conversation.userId !== req.user.id) {
      return res.status(404).json({ error: 'Message not found.' });
    }
    if (message.role !== 'user') {
      return res.status(400).json({ error: 'Only user messages can be edited.' });
    }

    const updated = await prisma.message.update({
      where: { id: message.id },
      data: { content: data.content },
    });

    if (data.truncateAfter) {
      await prisma.message.deleteMany({
        where: {
          conversationId: message.conversationId,
          createdAt: { gt: message.createdAt },
        },
      });
    }

    await prisma.conversation.update({
      where: { id: message.conversationId },
      data: { updatedAt: new Date() },
    });

    res.json({ message: updated });
  } catch (err) {
    next(err);
  }
});

export default router;

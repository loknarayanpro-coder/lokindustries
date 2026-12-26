import { Router } from 'express';
import { prisma } from '../config/db.js';
import { PERSONALITY_MODES, PROVIDER_PRESETS } from '../config/personalities.js';
import { requireAuth } from '../middleware/auth.js';
import { createAIProvider } from '../services/ai/providerFactory.js';
import {
  ensureActiveConfig,
  resolveProviderRuntime,
  serializeSettingsResponse,
} from '../services/settingsService.js';
import { encryptSecret } from '../utils/crypto.js';
import { parseBody, updateSettingsSchema } from '../utils/validation.js';

const router = Router();
router.use(requireAuth);

router.get('/settings', async (req, res, next) => {
  try {
    const config = await ensureActiveConfig(req.user.id);
    res.json({
      ...serializeSettingsResponse(req.user, config),
      presets: PROVIDER_PRESETS,
      personalities: Object.values(PERSONALITY_MODES).map(({ id, label, shortLabel, description }) => ({
        id,
        label,
        shortLabel,
        description,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/settings', async (req, res, next) => {
  try {
    const data = parseBody(updateSettingsSchema, req, res);
    if (!data) return;

    const userUpdates = {};
    for (const key of [
      'ownerName',
      'assistantName',
      'activePersonality',
      'responseStyle',
      'language',
      'memoryEnabled',
      'memoryAutoSave',
      'automationEnabled',
      'voiceRate',
      'voiceName',
    ]) {
      if (data[key] !== undefined) userUpdates[key] = data[key];
    }

    const updatedUser =
      Object.keys(userUpdates).length > 0
        ? await prisma.userSettings.update({
            where: { id: req.user.id },
            data: userUpdates,
          })
        : req.user;

    let config = await ensureActiveConfig(req.user.id);
    if (data.provider) {
      const p = data.provider;
      const providerUpdates = {};
      if (p.name !== undefined) providerUpdates.name = p.name;
      if (p.preset !== undefined) providerUpdates.preset = p.preset;
      if (p.providerType !== undefined) providerUpdates.providerType = p.providerType;
      if (p.baseUrl !== undefined) providerUpdates.baseUrl = p.baseUrl;
      if (p.model !== undefined) providerUpdates.model = p.model;
      if (p.systemInstructions !== undefined) providerUpdates.systemInstructions = p.systemInstructions;
      if (p.temperature !== undefined) providerUpdates.temperature = p.temperature;
      if (p.maxTokens !== undefined) providerUpdates.maxTokens = p.maxTokens;

      if (p.clearApiKey) {
        providerUpdates.encryptedApiKey = null;
        providerUpdates.apiKeyIv = null;
        providerUpdates.apiKeyTag = null;
        providerUpdates.apiKeyLastFour = null;
      } else if (typeof p.apiKey === 'string' && p.apiKey.trim().length > 0) {
        const encrypted = encryptSecret(p.apiKey.trim());
        Object.assign(providerUpdates, encrypted);
      }

      if (Object.keys(providerUpdates).length > 0) {
        config = await prisma.assistantConfiguration.update({
          where: { id: config.id },
          data: providerUpdates,
        });
      }
    }

    res.json(serializeSettingsResponse(updatedUser, config));
  } catch (err) {
    next(err);
  }
});

router.post('/settings/test-provider', async (req, res, next) => {
  try {
    const config = await ensureActiveConfig(req.user.id);
    const runtime = resolveProviderRuntime(config);
    const provider = createAIProvider(runtime);
    const result = await provider.testConnection();
    res.status(result.ok ? 200 : 502).json(result);
  } catch (err) {
    res.status(400).json({ ok: false, message: err.message });
  }
});

router.get('/export', async (req, res, next) => {
  try {
    const [conversations, memories, tasks, reminders, notes, projects] = await Promise.all([
      prisma.conversation.findMany({
        where: { userId: req.user.id },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.memory.findMany({ where: { userId: req.user.id } }),
      prisma.task.findMany({ where: { userId: req.user.id } }),
      prisma.reminder.findMany({ where: { userId: req.user.id } }),
      prisma.note.findMany({ where: { userId: req.user.id } }),
      prisma.project.findMany({ where: { userId: req.user.id } }),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      assistantName: req.user.assistantName,
      ownerName: req.user.ownerName,
      conversations,
      memories,
      tasks,
      reminders,
      notes,
      projects,
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="lok-industries-export.json"');
    res.send(JSON.stringify(payload, null, 2));
  } catch (err) {
    next(err);
  }
});

export default router;

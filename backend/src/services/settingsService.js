import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { decryptSecret } from '../utils/crypto.js';

function isLocalEndpoint(baseUrl) {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(baseUrl || '');
}

export async function ensureActiveConfig(userId) {
  let config = await prisma.assistantConfiguration.findFirst({
    where: { userId, isActive: true },
    orderBy: { updatedAt: 'desc' },
  });

  if (!config) {
    config = await prisma.assistantConfiguration.create({
      data: {
        userId,
        name: 'Primary Provider',
        providerType: env.ai.provider,
        preset: isLocalEndpoint(env.ai.baseUrl) ? 'ollama' : 'openai',
        baseUrl: env.ai.baseUrl,
        model: env.ai.model,
        systemInstructions: '',
        personalityMode: 'normal',
        temperature: 0.7,
        maxTokens: 2048,
        isActive: true,
      },
    });
  }
  return config;
}

export function resolveProviderRuntime(config) {
  const dbKey = decryptSecret(config.encryptedApiKey, config.apiKeyIv, config.apiKeyTag);
  const effectiveKey = dbKey || env.ai.apiKey || '';
  const baseUrl = config.baseUrl || env.ai.baseUrl || '';
  const model = config.model || env.ai.model || '';
  const local = isLocalEndpoint(baseUrl);

  let keySource = 'none';
  if (dbKey) keySource = 'settings';
  else if (env.ai.apiKey) keySource = 'env';

  const configured = Boolean(baseUrl && model && (effectiveKey || local));

  return {
    id: config.id,
    name: config.name,
    preset: config.preset,
    providerType: config.providerType,
    baseUrl,
    model,
    apiKey: effectiveKey,
    apiKeyLastFour: dbKey ? config.apiKeyLastFour : env.ai.apiKey ? env.ai.apiKey.slice(-4) : null,
    keySource,
    isLocal: local,
    configured,
    systemInstructions: config.systemInstructions || '',
    personalityMode: config.personalityMode || 'normal',
    temperature: config.temperature ?? 0.7,
    maxTokens: config.maxTokens ?? 2048,
    requestTimeoutMs: env.ai.requestTimeoutMs,
  };
}

export function serializeSettingsResponse(user, config) {
  const runtime = resolveProviderRuntime(config);
  return {
    user: {
      id: user.id,
      ownerName: user.ownerName,
      ownerEmail: user.ownerEmail,
      assistantName: user.assistantName,
      activePersonality: user.activePersonality,
      responseStyle: user.responseStyle,
      language: user.language,
      theme: user.theme,
      voiceName: user.voiceName,
      voiceRate: user.voiceRate,
      memoryEnabled: user.memoryEnabled,
      memoryAutoSave: user.memoryAutoSave,
      automationEnabled: user.automationEnabled,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    },
    provider: {
      id: runtime.id,
      name: runtime.name,
      preset: runtime.preset,
      providerType: runtime.providerType,
      baseUrl: runtime.baseUrl,
      model: runtime.model,
      hasApiKey: Boolean(runtime.apiKey),
      apiKeyLastFour: runtime.apiKeyLastFour,
      keySource: runtime.keySource,
      isLocal: runtime.isLocal,
      configured: runtime.configured,
      systemInstructions: runtime.systemInstructions,
      temperature: runtime.temperature,
      maxTokens: runtime.maxTokens,
    },
  };
}

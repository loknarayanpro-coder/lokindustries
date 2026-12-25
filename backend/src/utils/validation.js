import { z } from 'zod';

const PERSONALITY_ENUM = z.enum(['normal', 'developer', 'study', 'research', 'productivity']);
const STYLE_ENUM = z.enum(['concise', 'balanced', 'detailed']);

export const setupSchema = z.object({
  ownerName: z.string().trim().min(1, 'Name is required').max(80),
  ownerEmail: z.string().trim().email('Valid email is required').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  assistantName: z.string().trim().min(1).max(40).optional(),
});

export const loginSchema = z.object({
  ownerEmail: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  personalityMode: PERSONALITY_ENUM.optional(),
});

export const updateConversationSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  personalityMode: PERSONALITY_ENUM.optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
});

export const updateMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message content cannot be empty').max(24000),
  truncateAfter: z.boolean().optional(),
});

export const chatStreamSchema = z.object({
  conversationId: z.string().min(1).optional(),
  message: z.string().trim().max(24000).optional(),
  personalityMode: PERSONALITY_ENUM.optional(),
  regenerate: z.boolean().optional(),
});

export const updateSettingsSchema = z.object({
  ownerName: z.string().trim().min(1).max(80).optional(),
  assistantName: z.string().trim().min(1).max(40).optional(),
  activePersonality: PERSONALITY_ENUM.optional(),
  responseStyle: STYLE_ENUM.optional(),
  language: z.string().trim().min(2).max(16).optional(),
  memoryEnabled: z.boolean().optional(),
  memoryAutoSave: z.boolean().optional(),
  automationEnabled: z.boolean().optional(),
  voiceRate: z.number().min(0.5).max(2).optional(),
  voiceName: z.string().max(120).nullable().optional(),
  provider: z
    .object({
      name: z.string().trim().min(1).max(80).optional(),
      preset: z.string().trim().min(1).max(40).optional(),
      providerType: z.enum(['openai-compatible']).optional(),
      baseUrl: z
        .string()
        .trim()
        .max(300)
        .refine(
          (val) => val === '' || /^https?:\/\/.+/i.test(val),
          'Base URL must start with http:// or https://',
        )
        .optional(),
      model: z.string().trim().max(120).optional(),
      apiKey: z.string().max(400).optional(),
      clearApiKey: z.boolean().optional(),
      systemInstructions: z.string().max(8000).optional(),
      temperature: z.number().min(0).max(2).optional(),
      maxTokens: z.number().int().min(64).max(16384).optional(),
    })
    .optional(),
});

export function parseBody(schema, req, res) {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({
      error: 'Validation failed',
      details: result.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
    return null;
  }
  return result.data;
}

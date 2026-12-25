import { OpenAICompatibleProvider } from './openaiCompatibleProvider.js';
import { AIProviderError } from './baseProvider.js';

export function createAIProvider(config) {
  switch (config.providerType || 'openai-compatible') {
    case 'openai-compatible':
      return new OpenAICompatibleProvider(config);
    default:
      throw new AIProviderError(`Unsupported provider type: ${config.providerType}`, {
        code: 'UNSUPPORTED_PROVIDER',
        status: 400,
      });
  }
}

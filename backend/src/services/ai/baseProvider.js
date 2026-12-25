/**
 * Base contract for AI providers.
 * All provider adapters must implement streamChat() and testConnection().
 */
export class BaseAIProvider {
  constructor(config) {
    this.config = config;
  }

  get name() {
    return this.config.preset || this.config.providerType || 'unknown';
  }

  get model() {
    return this.config.model || '';
  }

  /**
   * @param {{ messages: Array<{role: string, content: string}>, signal?: AbortSignal, onToken?: (text: string) => void }} _params
   * @returns {Promise<{ content: string, model: string, usage: object | null }>}
   */
  async streamChat(_params) {
    throw new Error('streamChat() must be implemented by provider subclass.');
  }

  /**
   * @returns {Promise<{ ok: boolean, message: string, models?: string[], latencyMs?: number }>}
   */
  async testConnection() {
    throw new Error('testConnection() must be implemented by provider subclass.');
  }
}

export class AIProviderError extends Error {
  constructor(message, { code = 'PROVIDER_ERROR', status = 502 } = {}) {
    super(message);
    this.name = 'AIProviderError';
    this.code = code;
    this.status = status;
  }
}

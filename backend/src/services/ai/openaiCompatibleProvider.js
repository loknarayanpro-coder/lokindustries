import { BaseAIProvider, AIProviderError } from './baseProvider.js';

function normalizeBaseUrl(url) {
  return (url || '').trim().replace(/\/+$/, '');
}

function isLocalEndpoint(baseUrl) {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(baseUrl);
}

function buildHeaders(apiKey) {
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

function parseProviderErrorBody(rawText, status) {
  try {
    const json = JSON.parse(rawText);
    const msg = json?.error?.message || json?.message || json?.error;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  } catch {
    // plain text fallback
  }
  if (status === 401) return 'Authentication failed. Check your API key in Settings.';
  if (status === 403) return 'Access denied by AI provider. Verify API key permissions.';
  if (status === 404) return 'Model or endpoint not found. Check Base URL and Model in Settings.';
  if (status === 429) return 'Rate limit or quota reached on the AI provider. Try again shortly.';
  return `AI provider returned HTTP ${status}.`;
}

export class OpenAICompatibleProvider extends BaseAIProvider {
  validateConfig() {
    const baseUrl = normalizeBaseUrl(this.config.baseUrl);
    if (!baseUrl) {
      throw new AIProviderError('AI Base URL is not configured. Open Settings to configure a provider.', {
        code: 'NOT_CONFIGURED',
        status: 400,
      });
    }
    if (!this.config.model) {
      throw new AIProviderError('AI Model is not configured. Open Settings to choose a model.', {
        code: 'NOT_CONFIGURED',
        status: 400,
      });
    }
    if (!this.config.apiKey && !isLocalEndpoint(baseUrl)) {
      throw new AIProviderError(
        'No API key configured for this provider. Add your API key in Settings or switch to a local provider like Ollama.',
        { code: 'MISSING_API_KEY', status: 400 },
      );
    }
    return baseUrl;
  }

  async streamChat({ messages, signal, onToken }) {
    const baseUrl = this.validateConfig();
    const endpoint = `${baseUrl}/chat/completions`;

    const payload = {
      model: this.config.model,
      messages,
      stream: true,
      temperature: this.config.temperature ?? 0.7,
      max_tokens: this.config.maxTokens ?? 2048,
      ...(baseUrl.includes('generativelanguage.googleapis.com') &&
      this.config.reasoningEffort !== false
        ? { reasoning_effort: this.config.reasoningEffort || 'low' }
        : {}),
    };

    const controller = new AbortController();
    const timeoutMs = this.config.requestTimeoutMs || 60000;
    const timeout = setTimeout(() => controller.abort(new Error('REQUEST_TIMEOUT')), timeoutMs);

    const onExternalAbort = () => controller.abort(signal?.reason || new Error('CLIENT_ABORT'));
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timeout);
        throw new AIProviderError('Generation stopped.', { code: 'ABORTED', status: 499 });
      }
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: buildHeaders(this.config.apiKey),
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timeout);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
      if (controller.signal.aborted) {
        const reason = controller.signal.reason?.message;
        if (reason === 'REQUEST_TIMEOUT') {
          throw new AIProviderError('AI provider request timed out.', { code: 'TIMEOUT', status: 504 });
        }
        throw new AIProviderError('Generation stopped.', { code: 'ABORTED', status: 499 });
      }
      throw new AIProviderError(
        `Could not connect to AI provider at ${baseUrl}. Ensure the server is running and reachable.`,
        { code: 'NETWORK_ERROR', status: 502 },
      );
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      clearTimeout(timeout);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
      throw new AIProviderError(parseProviderErrorBody(errText, response.status), {
        code: response.status === 429 ? 'RATE_LIMIT' : 'UPSTREAM_ERROR',
        status: response.status === 429 ? 429 : 502,
      });
    }

    let fullContent = '';
    let resolvedModel = this.config.model;
    let usage = null;
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || !line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') continue;

          try {
            const parsed = JSON.parse(data);
            if (parsed.model) resolvedModel = parsed.model;
            if (parsed.usage) usage = parsed.usage;

            const delta = parsed.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              fullContent += delta;
              if (onToken) onToken(delta);
            }
          } catch {
            // Skip malformed SSE keep-alive chunks
          }
        }
      }
    } catch (err) {
      if (controller.signal.aborted) {
        return { content: fullContent, model: resolvedModel, usage, aborted: true };
      }
      throw new AIProviderError(`Stream interrupted: ${err.message}`, {
        code: 'STREAM_ERROR',
        status: 502,
      });
    } finally {
      clearTimeout(timeout);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
    }

    return { content: fullContent, model: resolvedModel, usage, aborted: false };
  }

  async testConnection() {
    const baseUrl = this.validateConfig();
    const started = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      const modelsRes = await fetch(`${baseUrl}/models`, {
        method: 'GET',
        headers: buildHeaders(this.config.apiKey),
        signal: controller.signal,
      });

      if (!modelsRes.ok) {
        const text = await modelsRes.text().catch(() => '');
        return {
          ok: false,
          message: parseProviderErrorBody(text, modelsRes.status),
          latencyMs: Date.now() - started,
        };
      }

      const json = await modelsRes.json().catch(() => ({}));
      const models = Array.isArray(json?.data)
        ? json.data
            .map((m) => m.id)
            .filter(Boolean)
            .slice(0, 30)
        : [];

      return {
        ok: true,
        message: `Connected to ${baseUrl}. Found ${models.length} model(s).`,
        models,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err.name === 'AbortError'
            ? `Connection to ${baseUrl} timed out.`
            : `Unable to reach ${baseUrl}. Check URL and network/local server status.`,
        latencyMs: Date.now() - started,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}

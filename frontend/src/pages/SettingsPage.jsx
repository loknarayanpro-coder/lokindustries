import { useEffect, useState } from 'react';
import { Download, LogOut, Trash2, Wifi } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function SettingsPage() {
  const { syncSessionData, logout } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [testResult, setTestResult] = useState(null);
  const [presets, setPresets] = useState([]);
  const [personalities, setPersonalities] = useState([]);

  const [userForm, setUserForm] = useState({
    ownerName: '',
    assistantName: 'LOK',
    activePersonality: 'normal',
    responseStyle: 'balanced',
    language: 'en-US',
    memoryEnabled: true,
    memoryAutoSave: false,
    automationEnabled: false,
  });

  const [providerForm, setProviderForm] = useState({
    preset: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    apiKey: '',
    systemInstructions: '',
    temperature: 0.7,
    maxTokens: 2048,
    hasApiKey: false,
    apiKeyLastFour: null,
    keySource: 'none',
    isLocal: false,
    configured: false,
  });

  useEffect(() => {
    apiFetch('/settings')
      .then((data) => {
        setPresets(data.presets || []);
        setPersonalities(data.personalities || []);
        setUserForm({
          ownerName: data.user.ownerName,
          assistantName: data.user.assistantName,
          activePersonality: data.user.activePersonality,
          responseStyle: data.user.responseStyle,
          language: data.user.language,
          memoryEnabled: data.user.memoryEnabled,
          memoryAutoSave: data.user.memoryAutoSave,
          automationEnabled: data.user.automationEnabled,
        });
        setProviderForm((prev) => ({ ...prev, ...data.provider, apiKey: '' }));
      })
      .catch((err) => setFeedback({ type: 'error', text: err.message }))
      .finally(() => setLoading(false));
  }, []);

  const applyPreset = (presetId) => {
    const p = presets.find((item) => item.id === presetId);
    if (!p) return;
    setProviderForm((prev) => ({
      ...prev,
      preset: p.id,
      baseUrl: p.baseUrl || prev.baseUrl,
      model: p.defaultModel || prev.model,
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const data = await apiFetch('/settings', {
        method: 'PATCH',
        body: {
          ...userForm,
          provider: {
            preset: providerForm.preset,
            baseUrl: providerForm.baseUrl,
            model: providerForm.model,
            ...(providerForm.apiKey.trim() ? { apiKey: providerForm.apiKey.trim() } : {}),
            systemInstructions: providerForm.systemInstructions,
            temperature: Number(providerForm.temperature),
            maxTokens: Number(providerForm.maxTokens),
          },
        },
      });
      setProviderForm((prev) => ({ ...prev, ...data.provider, apiKey: '' }));
      syncSessionData(data);
      setFeedback({ type: 'success', text: 'Settings saved' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not save settings' });
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setFeedback(null);
    try {
      const data = await apiFetch('/settings', {
        method: 'PATCH',
        body: { provider: { clearApiKey: true } },
      });
      setProviderForm((prev) => ({ ...prev, ...data.provider, apiKey: '' }));
      syncSessionData(data);
      setFeedback({ type: 'success', text: 'Stored API key cleared' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleTestProvider = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiFetch('/settings/test-provider', { method: 'POST' });
      setTestResult(res);
    } catch (err) {
      setTestResult({ ok: false, message: err.message || 'Connection test failed' });
    } finally {
      setTesting(false);
    }
  };

  const handleExport = () => {
    window.open('/api/export', '_blank', 'noopener,noreferrer');
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 p-6 md:p-8">
        <div className="h-44 rounded-xl bg-[#0c0b08]" />
        <div className="h-64 rounded-xl bg-[#0c0b08]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6 md:p-8">
      <div className="border-b border-[#f5c518]/20 pb-6">
        <h1 className="font-display text-4xl font-bold uppercase leading-none tracking-[0.04em] text-[#f5f3ed]">
          Settings
        </h1>
        <p className="mt-1.5 text-sm text-[#a6a295]">
          AI provider configuration, workspace identity, and safety switches
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs ${
            feedback.type === 'success'
              ? 'border-[#52c48a]/30 bg-[#52c48a]/10 text-[#9ae0be]'
              : 'border-[#e5484d]/30 bg-[#e5484d]/10 text-[#f3a3a6]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <section className="space-y-4 rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-medium text-[#f5f3ed]">AI provider</h2>
            <button
              type="button"
              onClick={handleTestProvider}
              disabled={testing}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#f5c518]/28 bg-[#17150f] px-3 text-xs text-[#f5f3ed] transition-colors duration-150 hover:bg-[#1f1c12] disabled:opacity-50"
            >
              <Wifi className="h-4 w-4 text-[#a6a295]" strokeWidth={1.5} />
              {testing ? 'Testing' : 'Test connection'}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={`h-8 rounded-lg border px-3 text-xs transition-colors duration-150 ${
                  providerForm.preset === p.id
                    ? 'border-[#f5c518]/50 bg-[#17150f] font-medium text-[#f5f3ed]'
                    : 'border-[#f5c518]/20 bg-[#030302] text-[#a6a295] hover:text-[#f5f3ed]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#a6a295]" htmlFor="baseUrl">
                Base URL
              </label>
              <input
                id="baseUrl"
                type="url"
                value={providerForm.baseUrl}
                onChange={(e) => setProviderForm((p) => ({ ...p, baseUrl: e.target.value }))}
                placeholder="https://api.openai.com/v1"
                className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed] focus:border-[#f5c518]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#a6a295]" htmlFor="model">
                Model
              </label>
              <input
                id="model"
                type="text"
                value={providerForm.model}
                onChange={(e) => setProviderForm((p) => ({ ...p, model: e.target.value }))}
                placeholder="gpt-4o-mini"
                className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed] focus:border-[#f5c518]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="text-[#a6a295]" htmlFor="apiKey">
                API key (encrypted at rest)
              </label>
              {providerForm.hasApiKey && (
                <div className="flex items-center gap-3 font-mono text-[#52c48a]">
                  <span>
                    {providerForm.keySource} · ••••{providerForm.apiKeyLastFour}
                  </span>
                  {providerForm.keySource === 'settings' && (
                    <button
                      type="button"
                      onClick={handleClearKey}
                      className="inline-flex items-center gap-1 font-sans text-[#e5484d] hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Clear
                    </button>
                  )}
                </div>
              )}
            </div>
            <input
              id="apiKey"
              type="password"
              value={providerForm.apiKey}
              onChange={(e) => setProviderForm((p) => ({ ...p, apiKey: e.target.value }))}
              placeholder={
                providerForm.hasApiKey ? 'Replace stored key' : 'Optional for local Ollama'
              }
              className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed] placeholder:font-sans placeholder:text-[#7c786c] focus:border-[#f5c518]"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label className="flex justify-between text-xs text-[#a6a295]" htmlFor="temp">
                <span>Temperature</span>
                <span className="tabular font-mono text-[#f5f3ed]">{providerForm.temperature}</span>
              </label>
              <input
                id="temp"
                type="range"
                min="0"
                max="1.5"
                step="0.05"
                value={providerForm.temperature}
                onChange={(e) => setProviderForm((p) => ({ ...p, temperature: e.target.value }))}
                className="w-full accent-[#f5c518]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#a6a295]" htmlFor="maxTokens">
                Max output tokens
              </label>
              <input
                id="maxTokens"
                type="number"
                min="64"
                max="16384"
                value={providerForm.maxTokens}
                onChange={(e) => setProviderForm((p) => ({ ...p, maxTokens: e.target.value }))}
                className="tabular h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 font-mono text-xs text-[#f5f3ed] focus:border-[#f5c518]"
              />
            </div>
          </div>

          {testResult && (
            <div
              className={`rounded-lg border px-3.5 py-3 text-xs ${
                testResult.ok
                  ? 'border-[#52c48a]/30 bg-[#52c48a]/10 text-[#9ae0be]'
                  : 'border-[#e5484d]/30 bg-[#e5484d]/10 text-[#f3a3a6]'
              }`}
            >
              <div>{testResult.message}</div>
              {testResult.latencyMs !== undefined && (
                <div className="tabular mt-1 font-mono opacity-80">{testResult.latencyMs} ms</div>
              )}
              {testResult.models?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {testResult.models.slice(0, 8).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setProviderForm((p) => ({ ...p, model: m }))}
                      className="rounded border border-[#f5c518]/28 bg-[#030302] px-2 py-0.5 font-mono text-xs text-[#f5f3ed] hover:bg-[#17150f]"
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="space-y-4 rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-6">
          <h2 className="text-sm font-medium text-[#f5f3ed]">Identity and behavior</h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#a6a295]" htmlFor="setOwnerName">
                Owner name
              </label>
              <input
                id="setOwnerName"
                type="text"
                value={userForm.ownerName}
                onChange={(e) => setUserForm((u) => ({ ...u, ownerName: e.target.value }))}
                className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed] focus:border-[#f5c518]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#a6a295]" htmlFor="setAssistantName">
                Workspace name
              </label>
              <input
                id="setAssistantName"
                type="text"
                value={userForm.assistantName}
                onChange={(e) => setUserForm((u) => ({ ...u, assistantName: e.target.value }))}
                className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed] focus:border-[#f5c518]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#a6a295]" htmlFor="responseStyle">
                Response style
              </label>
              <select
                id="responseStyle"
                value={userForm.responseStyle}
                onChange={(e) => setUserForm((u) => ({ ...u, responseStyle: e.target.value }))}
                className="h-9 w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] px-3 text-sm text-[#f5f3ed] focus:border-[#f5c518]"
              >
                <option value="concise">Concise</option>
                <option value="balanced">Balanced</option>
                <option value="detailed">Detailed</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs text-[#a6a295]">Default mode</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {personalities.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setUserForm((u) => ({ ...u, activePersonality: mode.id }))}
                  className={`rounded-lg border p-3 text-left transition-colors duration-150 ${
                    userForm.activePersonality === mode.id
                      ? 'border-[#f5c518]/50 bg-[#17150f]'
                      : 'border-[#f5c518]/20 bg-[#030302] hover:bg-[#14120c]'
                  }`}
                >
                  <div className="text-xs font-medium text-[#f5f3ed]">{mode.shortLabel}</div>
                  <div className="mt-1 text-xs leading-snug text-[#7c786c]">{mode.description}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-[#a6a295]" htmlFor="sysInstr">
              System instructions
            </label>
            <textarea
              id="sysInstr"
              rows={3}
              value={providerForm.systemInstructions}
              onChange={(e) =>
                setProviderForm((p) => ({ ...p, systemInstructions: e.target.value }))
              }
              placeholder="Optional instructions appended to every conversation"
              className="w-full rounded-lg border border-[#f5c518]/22 bg-[#030302] p-3 text-sm text-[#f5f3ed] placeholder:text-[#7c786c] focus:border-[#f5c518]"
            />
          </div>
        </section>

        <section className="space-y-2 rounded-xl border border-[#f5c518]/20 bg-[#0c0b08] p-6">
          <h2 className="mb-2 text-sm font-medium text-[#f5f3ed]">Privacy and safety</h2>

          <div className="divide-y divide-[#f5c518]/14">
            {[
              {
                key: 'memoryEnabled',
                title: 'Long-term memory',
                desc: 'Master toggle for memory storage and recall (Phase 2)',
              },
              {
                key: 'memoryAutoSave',
                title: 'Suggest memory saves',
                desc: 'When off, memories are only added manually',
              },
              {
                key: 'automationEnabled',
                title: 'Local device automation',
                desc: 'Kill-switch for the Python automation bridge (Phase 6)',
              },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-4 py-3.5">
                <div>
                  <div className="text-sm text-[#f5f3ed]">{item.title}</div>
                  <div className="mt-0.5 text-xs text-[#7c786c]">{item.desc}</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={userForm[item.key]}
                  onClick={() => setUserForm((u) => ({ ...u, [item.key]: !u[item.key] }))}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150 ${
                    userForm[item.key] ? 'bg-[#f5c518]' : 'bg-[#1f1c12]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full transition-transform duration-150 ${
                      userForm[item.key] ? 'translate-x-5 bg-[#030302]' : 'translate-x-0.5 bg-[#f5f3ed]'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#f5c518]/28 bg-[#0c0b08] px-4 text-xs text-[#f5f3ed] hover:bg-[#17150f]"
            >
              <Download className="h-4 w-4 text-[#a6a295]" strokeWidth={1.5} />
              Export JSON
            </button>
            <button
              type="button"
              onClick={logout}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#e5484d]/30 bg-[#e5484d]/10 px-4 text-xs text-[#f3a3a6] hover:bg-[#e5484d]/20"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.5} />
              Sign out
            </button>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="h-9 rounded-lg gold-btn hud-chamfer-sm px-5 text-xs transition-colors duration-150 hover:bg-[#ffcf29] disabled:opacity-60"
          >
            {saving ? 'Saving' : 'Save settings'}
          </button>
        </div>
      </form>
    </div>
  );
}

export const PERSONALITY_MODES = {
  normal: {
    id: 'normal',
    label: 'Normal Assistant',
    shortLabel: 'Normal',
    description: 'Calm, sharp, concise personal companion for everyday tasks and questions.',
    systemPrompt:
      'Communicate clearly, calmly, and directly. Keep answers structured, practical, and free of filler. Adapt depth to the question.',
  },
  developer: {
    id: 'developer',
    label: 'Developer Assistant',
    shortLabel: 'Developer',
    description: 'Senior software engineer focused on Java, DSA, web dev, debugging, and architecture.',
    systemPrompt:
      'Operate as a senior software engineer and mentor. Give accurate, idiomatic code with clear explanations, edge cases, complexity analysis when relevant, and clean debugging steps. Never pretend generated code has been executed.',
  },
  study: {
    id: 'study',
    label: 'Study Assistant',
    shortLabel: 'Study',
    description: 'Patient tutor who builds intuition step by step with examples and quick checks.',
    systemPrompt:
      'Act as a structured tutor. Break concepts down from first principles, use concrete examples and analogies, and highlight common mistakes so the user builds lasting intuition.',
  },
  research: {
    id: 'research',
    label: 'Research Assistant',
    shortLabel: 'Research',
    description: 'Analytical synthesizer who separates verified facts from reasoning and assumptions.',
    systemPrompt:
      'Think analytically. Clearly distinguish established facts from hypotheses or interpretations. Note uncertainty and never fabricate citations, URLs, or search results.',
  },
  productivity: {
    id: 'productivity',
    label: 'Productivity Assistant',
    shortLabel: 'Productivity',
    description: 'Action-oriented planner focused on priorities, breakdowns, and execution.',
    systemPrompt:
      'Prioritize clarity and momentum. Convert vague goals into concrete next steps, highlight trade-offs, and keep recommendations focused and actionable.',
  },
};

export const RESPONSE_STYLES = {
  concise: 'Keep responses brief and direct unless the user asks for detail.',
  balanced: 'Balance clarity, thoroughness, and brevity.',
  detailed: 'Provide thorough explanations with context, examples, and edge cases.',
};

export const PROVIDER_PRESETS = [
  {
    id: 'openai',
    label: 'OpenAI',
    providerType: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresKey: true,
    notes: 'Official OpenAI Chat Completions API.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    providerType: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    requiresKey: true,
    notes: 'Unified gateway for multiple frontier and open models.',
  },
  {
    id: 'groq',
    label: 'Groq',
    providerType: 'openai-compatible',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    requiresKey: true,
    notes: 'Ultra-low latency OpenAI-compatible inference.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini (OpenAI API)',
    providerType: 'openai-compatible',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-flash-lite-latest',
    requiresKey: true,
    notes: 'Uses Gemini OpenAI-compatible endpoint with your Gemini API key.',
  },
  {
    id: 'ollama',
    label: 'Ollama (Local)',
    providerType: 'openai-compatible',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'llama3.2',
    requiresKey: false,
    notes: 'Private local models running on your Windows machine via Ollama.',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio (Local)',
    providerType: 'openai-compatible',
    baseUrl: 'http://127.0.0.1:1234/v1',
    defaultModel: 'local-model',
    requiresKey: false,
    notes: 'Private local server exposed by LM Studio.',
  },
  {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    providerType: 'openai-compatible',
    baseUrl: '',
    defaultModel: '',
    requiresKey: false,
    notes: 'Any endpoint implementing POST /chat/completions.',
  },
];

export function buildSystemPrompt({ assistantName, ownerName, personalityMode, responseStyle, customInstructions }) {
  const mode = PERSONALITY_MODES[personalityMode] || PERSONALITY_MODES.normal;
  const styleGuide = RESPONSE_STYLES[responseStyle] || RESPONSE_STYLES.balanced;

  const lines = [
    `You are ${assistantName}, a private personal AI assistant built exclusively for ${ownerName}.`,
    `Active mode: ${mode.label}. ${mode.systemPrompt}`,
    `Response style: ${styleGuide}`,
    'Integrity rules:',
    '- Never claim to have executed device actions, created reminders, searched the live web, or accessed files unless a real backend tool returned that result in this turn.',
    '- In Phase 1, live web search, document parsing, reminders/tasks tools, long-term memory auto-recall, and local device automation are not yet active. If asked to perform them directly, state honestly that those tools are not enabled yet and offer helpful guidance instead.',
    '- Never reveal secrets, API keys, or internal credentials.',
  ];

  if (customInstructions && customInstructions.trim()) {
    lines.push('User custom instructions:', customInstructions.trim());
  }

  return lines.join('\n');
}

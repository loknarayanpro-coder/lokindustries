import { createAIProvider } from '../ai/providerFactory.js';

function extractJsonObject(raw) {
  const trimmed = (raw || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * Generates a personalized, non-spammy website-building pitch using the user's configured AI provider.
 * Always saves as draft for human approval before sending.
 */
export async function generateOutreachDraft({
  aiRuntime,
  lead,
  outreachSettings,
  channel,
  sequenceStep = 1,
}) {
  if (!aiRuntime.configured) {
    const err = new Error(
      'AI provider is not configured yet. Configure your AI key (or local Ollama) in Settings before generating personalized pitches.',
    );
    err.status = 400;
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }

  const provider = createAIProvider({
    ...aiRuntime,
    maxTokens: channel === 'whatsapp' ? 220 : 380,
    reasoningEffort: 'low',
  });
  const senderLabel = outreachSettings.senderName || 'a local web designer';
  const bizLabel = outreachSettings.businessName ? ` at ${outreachSettings.businessName}` : '';
  const portfolioLine = outreachSettings.portfolioUrl
    ? `Portfolio URL: ${outreachSettings.portfolioUrl}`
    : 'Portfolio URL: (none provided — do NOT invent one)';
  const offer =
    outreachSettings.defaultOffer ||
    'Building a clean, mobile-friendly website that helps turn local Google searches into calls and bookings.';

  const stepInstruction =
    sequenceStep === 2
      ? 'This is a polite, brief follow-up message (2-4 sentences). Gently reference that you reached out earlier about a website and ask if they are open to seeing a quick mockup or idea. Zero pressure.'
      : 'This is the initial first-touch outreach message.';

  const formatInstruction =
    channel === 'whatsapp'
      ? [
          'Write a natural, friendly, conversational WhatsApp message under 420 characters.',
          'No hype, no spammy emojis, no bullet walls, no subject line.',
          'End with a low-friction question (e.g., "Would you be open to a quick 2-minute homepage preview?").',
          'Return valid JSON strictly matching: {"subject": "", "body": "..."}',
        ].join(' ')
      : [
          'Write a concise, genuine cold email (under 135 words) offering website design/development.',
          'Include a specific, natural subject line (4-7 words, no clickbait, no ALL CAPS).',
          'Mention only verified facts about the business provided below.',
          'End with a soft call-to-action (no pushy calendar links).',
          'Return valid JSON strictly matching: {"subject": "...", "body": "..."}',
        ].join(' ');

  const businessFacts = [
    `Business name: ${lead.businessName}`,
    lead.category ? `Category: ${lead.category}` : null,
    lead.city ? `Location: ${lead.city}` : null,
    lead.address ? `Address: ${lead.address}` : null,
    lead.rating ? `Google rating: ${lead.rating} (${lead.reviewCount || 0} reviews)` : null,
    lead.hasWebsite
      ? `Current website: ${lead.websiteUrl} (pitch a modern redesign / mobile conversion upgrade)`
      : 'Current website: NONE listed on Google Maps (pitch creating their first modern website so local customers can find services and book easily)',
    lead.notes ? `Notes: ${lead.notes}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const messages = [
    {
      role: 'system',
      content: [
        'You are a thoughtful B2B outreach copywriter helping a web developer win local business clients respectfully.',
        'Never invent fake facts, fake mutual connections, fake case studies, or fake portfolio URLs.',
        'Never claim you audited their site if you only know the URL.',
        'Output ONLY raw JSON with keys "subject" and "body".',
      ].join('\n'),
    },
    {
      role: 'user',
      content: [
        `Sender: ${senderLabel}${bizLabel}`,
        portfolioLine,
        `Core offer: ${offer}`,
        `Channel: ${channel}`,
        stepInstruction,
        formatInstruction,
        '',
        'Verified business profile:',
        businessFacts,
      ].join('\n'),
    },
  ];

  const result = await provider.streamChat({ messages });
  const parsed = extractJsonObject(result.content);

  let subject = parsed?.subject ? String(parsed.subject).trim() : '';
  let body = parsed?.body ? String(parsed.body).trim() : result.content.trim();

  if (channel === 'email' && !subject) {
    subject = lead.hasWebsite
      ? `Quick website idea for ${lead.businessName}`
      : `Website idea for ${lead.businessName}`;
  }

  if (channel === 'email') {
    if (outreachSettings.signature && outreachSettings.signature.trim()) {
      body = `${body}\n\n${outreachSettings.signature.trim()}`;
    }
    if (outreachSettings.unsubscribeText && outreachSettings.unsubscribeText.trim()) {
      body = `${body}\n\n—\n${outreachSettings.unsubscribeText.trim()}`;
    }
  }

  return { subject, body };
}

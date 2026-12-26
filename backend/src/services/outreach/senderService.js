import nodemailer from 'nodemailer';
import { prisma } from '../../config/db.js';
import { ensureOutreachSettings, resolveOutreachRuntime } from './outreachSettingsService.js';

function startOfTodayUtc() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export async function getTodaySentCounts(userId) {
  const since = startOfTodayUtc();
  const [emailSentToday, whatsappSentToday] = await Promise.all([
    prisma.outreachMessage.count({
      where: { userId, channel: 'email', status: 'sent', sentAt: { gte: since } },
    }),
    prisma.outreachMessage.count({
      where: { userId, channel: 'whatsapp', status: 'sent', sentAt: { gte: since } },
    }),
  ]);
  return { emailSentToday, whatsappSentToday };
}

function stripHeaderInjection(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

async function sendViaResend({ runtime, to, subject, body }) {
  const safeName = stripHeaderInjection(runtime.senderName);
  const safeEmail = stripHeaderInjection(runtime.senderEmail);
  const safeReply = stripHeaderInjection(runtime.replyToEmail);
  const safeSubject = stripHeaderInjection(subject);
  const from = safeName ? `${safeName} <${safeEmail}>` : safeEmail;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${runtime.resendApiKey}`,
    },
    body: JSON.stringify({
      from,
      to: [stripHeaderInjection(to)],
      subject: safeSubject,
      text: body,
      ...(safeReply ? { reply_to: safeReply } : {}),
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.message || `Resend returned HTTP ${response.status}.`);
  }
  return data?.id || null;
}

async function sendViaSmtp({ runtime, to, subject, body }) {
  const transporter = nodemailer.createTransport({
    host: runtime.smtpHost,
    port: runtime.smtpPort || 587,
    secure: Boolean(runtime.smtpSecure),
    auth: {
      user: runtime.smtpUser,
      pass: runtime.smtpPass,
    },
  });

  const safeName = stripHeaderInjection(runtime.senderName).replace(/"/g, '');
  const safeEmail = stripHeaderInjection(runtime.senderEmail);
  const safeReply = stripHeaderInjection(runtime.replyToEmail);
  const from = safeName ? `"${safeName}" <${safeEmail}>` : safeEmail;

  const info = await transporter.sendMail({
    from,
    to: stripHeaderInjection(to),
    subject: stripHeaderInjection(subject),
    text: body,
    ...(safeReply ? { replyTo: safeReply } : {}),
  });

  return info?.messageId || null;
}

async function sendViaWhatsappCloud({ runtime, phone, body }) {
  const digits = (phone || '').replace(/[^\d]/g, '');
  if (!digits || digits.length < 7) {
    throw new Error('Lead phone number is missing or invalid for WhatsApp API.');
  }

  const phoneId = String(runtime.whatsappPhoneNumberId || '').trim();
  if (!/^\d{5,25}$/.test(phoneId)) {
    throw new Error('WhatsApp Phone Number ID is invalid (must contain only digits).');
  }
  const endpoint = `https://graph.facebook.com/v21.0/${phoneId}/messages`;

  const payload = runtime.whatsappTemplateName
    ? {
        messaging_product: 'whatsapp',
        to: digits,
        type: 'template',
        template: {
          name: runtime.whatsappTemplateName,
          language: { code: runtime.whatsappTemplateLang || 'en_US' },
        },
      }
    : {
        messaging_product: 'whatsapp',
        to: digits,
        type: 'text',
        text: { preview_url: true, body },
      };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${runtime.whatsappToken}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data?.error?.message || `WhatsApp Cloud API returned HTTP ${response.status}.`,
    );
  }
  return data?.messages?.[0]?.id || null;
}

/**
 * Safely sends one approved outreach message after enforcing:
 * 1) Global outreach kill-switch
 * 2) Lead opt-out check
 * 3) Approved status requirement
 * 4) Daily channel send cap
 * 5) Valid official provider credentials
 */
export async function sendApprovedMessage({ userId, messageId }) {
  const settings = await ensureOutreachSettings(userId);
  const runtime = resolveOutreachRuntime(settings);

  if (!runtime.outreachEnabled) {
    const err = new Error(
      'Sending is currently PAUSED. Turn on "Enable Automated Sending" in Outreach → Setup & API Keys first.',
    );
    err.status = 403;
    err.code = 'OUTREACH_PAUSED';
    throw err;
  }

  const message = await prisma.outreachMessage.findFirst({
    where: { id: messageId, userId },
    include: { lead: true },
  });
  if (!message) {
    const err = new Error('Outreach message not found.');
    err.status = 404;
    throw err;
  }

  if (message.status !== 'approved') {
    const err = new Error('Only approved messages can be sent. Approve this draft first.');
    err.status = 400;
    err.code = 'NOT_APPROVED';
    throw err;
  }

  if (message.lead.optedOut || message.lead.status === 'opted_out') {
    await prisma.outreachMessage.update({
      where: { id: message.id },
      data: { status: 'cancelled', error: 'Lead opted out — message cancelled.' },
    });
    const err = new Error('This lead has opted out. Sending blocked.');
    err.status = 409;
    err.code = 'LEAD_OPTED_OUT';
    throw err;
  }

  const { emailSentToday, whatsappSentToday } = await getTodaySentCounts(userId);
  if (message.channel === 'email' && emailSentToday >= runtime.dailyEmailCap) {
    const err = new Error(`Daily email cap reached (${emailSentToday}/${runtime.dailyEmailCap}).`);
    err.status = 429;
    err.code = 'DAILY_CAP_REACHED';
    throw err;
  }
  if (message.channel === 'whatsapp' && whatsappSentToday >= runtime.dailyWhatsappCap) {
    const err = new Error(
      `Daily WhatsApp cap reached (${whatsappSentToday}/${runtime.dailyWhatsappCap}).`,
    );
    err.status = 429;
    err.code = 'DAILY_CAP_REACHED';
    throw err;
  }

  if (message.channel === 'email') {
    if (!message.lead.email) {
      const err = new Error('Lead does not have an email address. Add an email before sending.');
      err.status = 400;
      throw err;
    }
    if (!runtime.emailConfigured) {
      const err = new Error(
        'Email provider is not configured. Configure Resend or SMTP in Outreach → Setup & API Keys.',
      );
      err.status = 400;
      err.code = 'EMAIL_NOT_CONFIGURED';
      throw err;
    }
  } else if (message.channel === 'whatsapp') {
    if (!message.lead.phone) {
      const err = new Error('Lead does not have a phone number.');
      err.status = 400;
      throw err;
    }
    if (!runtime.whatsappConfigured) {
      const err = new Error(
        'WhatsApp Business Cloud API is not configured. Use the "Open in WhatsApp" button for manual review, or add Cloud API credentials in Outreach → Setup & API Keys.',
      );
      err.status = 400;
      err.code = 'WHATSAPP_NOT_CONFIGURED';
      throw err;
    }
  }

  await prisma.outreachMessage.update({
    where: { id: message.id },
    data: { status: 'sending', error: null },
  });

  try {
    let providerMessageId = null;
    if (message.channel === 'email') {
      providerMessageId =
        runtime.emailProvider === 'resend'
          ? await sendViaResend({
              runtime,
              to: message.lead.email,
              subject: message.subject || `Website idea for ${message.lead.businessName}`,
              body: message.body,
            })
          : await sendViaSmtp({
              runtime,
              to: message.lead.email,
              subject: message.subject || `Website idea for ${message.lead.businessName}`,
              body: message.body,
            });
    } else {
      providerMessageId = await sendViaWhatsappCloud({
        runtime,
        phone: message.lead.phone,
        body: message.body,
      });
    }

    const updated = await prisma.outreachMessage.update({
      where: { id: message.id },
      data: {
        status: 'sent',
        sentAt: new Date(),
        providerMessageId,
        error: null,
      },
      include: { lead: true },
    });

    await prisma.lead.update({
      where: { id: message.lead.id },
      data: {
        status: ['replied', 'won'].includes(message.lead.status)
          ? message.lead.status
          : 'contacted',
        lastContactedAt: new Date(),
      },
    });

    return updated;
  } catch (err) {
    await prisma.outreachMessage.update({
      where: { id: message.id },
      data: { status: 'failed', error: err.message },
    });
    throw err;
  }
}

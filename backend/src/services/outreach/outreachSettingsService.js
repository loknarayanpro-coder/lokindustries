import { prisma } from '../../config/db.js';
import { decryptSecret } from '../../utils/crypto.js';

export async function ensureOutreachSettings(userId) {
  const existing = await prisma.outreachSettings.findUnique({ where: { userId } });
  if (existing) return existing;
  return prisma.outreachSettings.upsert({
    where: { userId },
    update: {},
    create: {
      userId,
      emailProvider: 'none',
      dailyEmailCap: 25,
      dailyWhatsappCap: 20,
      minDelaySeconds: 15,
      outreachEnabled: false,
    },
  });
}

export function resolveOutreachRuntime(settings) {
  const googlePlacesKey = decryptSecret(
    settings.encryptedGooglePlacesKey,
    settings.googleKeyIv,
    settings.googleKeyTag,
  );
  const resendApiKey = decryptSecret(
    settings.encryptedResendKey,
    settings.resendKeyIv,
    settings.resendKeyTag,
  );
  const smtpPass = decryptSecret(
    settings.encryptedSmtpPass,
    settings.smtpPassIv,
    settings.smtpPassTag,
  );
  const whatsappToken = decryptSecret(
    settings.encryptedWhatsappToken,
    settings.whatsappTokenIv,
    settings.whatsappTokenTag,
  );

  const emailConfigured =
    settings.emailProvider === 'resend'
      ? Boolean(resendApiKey && settings.senderEmail)
      : settings.emailProvider === 'smtp'
        ? Boolean(settings.smtpHost && settings.smtpUser && smtpPass && settings.senderEmail)
        : false;

  const whatsappConfigured = Boolean(settings.whatsappPhoneNumberId && whatsappToken);

  return {
    ...settings,
    googlePlacesKey,
    resendApiKey,
    smtpPass,
    whatsappToken,
    googlePlacesConfigured: Boolean(googlePlacesKey),
    emailConfigured,
    whatsappConfigured,
  };
}

export function serializeOutreachSettings(settings) {
  const rt = resolveOutreachRuntime(settings);
  return {
    senderName: rt.senderName,
    businessName: rt.businessName,
    portfolioUrl: rt.portfolioUrl,
    senderEmail: rt.senderEmail,
    replyToEmail: rt.replyToEmail,
    defaultOffer: rt.defaultOffer,
    signature: rt.signature,
    unsubscribeText: rt.unsubscribeText,

    googlePlacesConfigured: rt.googlePlacesConfigured,
    googleKeyLastFour: rt.googleKeyLastFour,

    emailProvider: rt.emailProvider,
    emailConfigured: rt.emailConfigured,
    resendKeyLastFour: rt.resendKeyLastFour,
    smtpHost: rt.smtpHost,
    smtpPort: rt.smtpPort,
    smtpSecure: rt.smtpSecure,
    smtpUser: rt.smtpUser,
    smtpPassLastFour: rt.smtpPassLastFour,

    whatsappPhoneNumberId: rt.whatsappPhoneNumberId,
    whatsappTemplateName: rt.whatsappTemplateName,
    whatsappTemplateLang: rt.whatsappTemplateLang,
    whatsappConfigured: rt.whatsappConfigured,
    whatsappTokenLastFour: rt.whatsappTokenLastFour,

    dailyEmailCap: rt.dailyEmailCap,
    dailyWhatsappCap: rt.dailyWhatsappCap,
    minDelaySeconds: rt.minDelaySeconds,
    outreachEnabled: rt.outreachEnabled,
  };
}

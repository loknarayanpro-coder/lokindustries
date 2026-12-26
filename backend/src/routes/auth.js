import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import {
  generateSessionToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../utils/crypto.js';
import { loginSchema, parseBody, setupSchema } from '../utils/validation.js';
import {
  clearSessionCookie,
  extractSessionToken,
  setSessionCookie,
} from '../middleware/auth.js';
import { ensureActiveConfig, serializeSettingsResponse } from '../services/settingsService.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please wait and try again.' },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-up attempts from this IP. Please try again later.' },
});

const DUMMY_PASSWORD = hashPassword('lok-industries-dummy-timing-shield');

async function createSession(req, res, userId) {
  const rawToken = generateSessionToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + env.sessionTtlDays * 24 * 60 * 60 * 1000);

  await Promise.all([
    prisma.session.create({
      data: {
        tokenHash,
        userId,
        userAgent: (req.headers['user-agent'] || '').slice(0, 250) || null,
        ipAddress: (req.ip || '').slice(0, 64) || null,
        expiresAt,
      },
    }),
    prisma.session
      .deleteMany({
        where: { userId, expiresAt: { lt: new Date() } },
      })
      .catch(() => {}),
  ]);

  setSessionCookie(res, rawToken, expiresAt);
  return { token: rawToken, expiresAt };
}

router.get('/status', async (req, res, next) => {
  try {
    const userCount = await prisma.userSettings.count();
    const initialized = userCount > 0;

    if (!initialized) {
      return res.json({ initialized: false, authenticated: false, user: null });
    }

    const rawToken = extractSessionToken(req);
    if (!rawToken) {
      return res.json({ initialized: true, authenticated: false, user: null });
    }

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: { user: true },
    });

    if (!session || session.expiresAt.getTime() < Date.now()) {
      clearSessionCookie(res);
      return res.json({ initialized: true, authenticated: false, user: null });
    }

    const config = await ensureActiveConfig(session.user.id);
    return res.json({
      initialized: true,
      authenticated: true,
      ...serializeSettingsResponse(session.user, config),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/setup', authLimiter, async (req, res, next) => {
  try {
    const existingCount = await prisma.userSettings.count();
    if (existingCount > 0) {
      return res.status(403).json({ error: 'Owner account is already initialized.' });
    }

    const data = parseBody(setupSchema, req, res);
    if (!data) return;

    const { hash, salt } = hashPassword(data.password);
    const user = await prisma.userSettings.create({
      data: {
        ownerName: data.ownerName,
        ownerEmail: data.ownerEmail.toLowerCase(),
        passwordHash: hash,
        passwordSalt: salt,
        assistantName: data.assistantName || 'LOK',
      },
    });

    const config = await ensureActiveConfig(user.id);
    await createSession(req, res, user.id);

    res.status(201).json({
      authenticated: true,
      initialized: true,
      ...serializeSettingsResponse(user, config),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/register', registerLimiter, async (req, res, next) => {
  try {
    const data = parseBody(setupSchema, req, res);
    if (!data) return;

    const normalizedEmail = data.ownerEmail.toLowerCase();
    const existing = await prisma.userSettings.findUnique({
      where: { ownerEmail: normalizedEmail },
      select: { id: true },
    });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const { hash, salt } = hashPassword(data.password);
    const user = await prisma.userSettings.create({
      data: {
        ownerName: data.ownerName,
        ownerEmail: normalizedEmail,
        passwordHash: hash,
        passwordSalt: salt,
        assistantName: data.assistantName || 'LOK',
      },
    });

    const config = await ensureActiveConfig(user.id);
    await createSession(req, res, user.id);

    res.status(201).json({
      authenticated: true,
      initialized: true,
      ...serializeSettingsResponse(user, config),
    });
  } catch (err) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    next(err);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const data = parseBody(loginSchema, req, res);
    if (!data) return;

    const user = await prisma.userSettings.findUnique({
      where: { ownerEmail: data.ownerEmail.toLowerCase() },
    });

    if (!user) {
      // Constant-time scrypt check to prevent email enumeration via response timing
      verifyPassword(data.password, DUMMY_PASSWORD.hash, DUMMY_PASSWORD.salt);
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (!verifyPassword(data.password, user.passwordHash, user.passwordSalt)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const config = await ensureActiveConfig(user.id);
    await createSession(req, res, user.id);

    res.json({
      authenticated: true,
      initialized: true,
      ...serializeSettingsResponse(user, config),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const rawToken = extractSessionToken(req);
    if (rawToken) {
      await prisma.session.deleteMany({
        where: { tokenHash: hashToken(rawToken) },
      });
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;

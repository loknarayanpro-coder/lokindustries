import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '..');
const testDbPath = path.join(backendRoot, 'prisma', 'test.db');

if (fs.existsSync(testDbPath)) {
  fs.rmSync(testDbPath, { force: true });
}

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'file:./test.db';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.AI_API_KEY = '';

execSync('npx prisma db push --skip-generate', {
  cwd: backendRoot,
  env: { ...process.env },
  stdio: 'pipe',
});

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/config/db.js');

const app = createApp();
let server;
let baseUrl;
let sessionCookie = '';
let conversationId = '';
let userMessageId = '';

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await prisma.$disconnect();
  await new Promise((resolve) => server.close(resolve));
  if (fs.existsSync(testDbPath)) {
    fs.rmSync(testDbPath, { force: true });
  }
});

async function api(urlPath, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (sessionCookie) headers.Cookie = sessionCookie;
  const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    sessionCookie = setCookie.split(';')[0];
  }
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, status: res.status, json, text };
}

test('health endpoint reports connected database', async () => {
  const { status, json } = await api('/api/health');
  assert.equal(status, 200);
  assert.equal(json.status, 'ok');
  assert.equal(json.database, 'connected');
});

test('protected routes reject unauthenticated access', async () => {
  const { status } = await api('/api/conversations');
  assert.equal(status, 401);
});

test('first-time setup initializes owner account and blocks duplicate setup', async () => {
  const statusBefore = await api('/api/auth/status');
  assert.equal(statusBefore.json.initialized, false);

  const setup = await api('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({
      ownerName: 'Alex',
      ownerEmail: 'alex@example.com',
      password: 'StrongPassword123!',
      assistantName: 'JARVIS',
    }),
  });
  assert.equal(setup.status, 201);
  assert.equal(setup.json.authenticated, true);
  assert.equal(setup.json.user.ownerName, 'Alex');

  const duplicate = await api('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({
      ownerName: 'Intruder',
      ownerEmail: 'evil@example.com',
      password: 'Password123!',
    }),
  });
  assert.equal(duplicate.status, 403);
});

test('conversation CRUD and dashboard reflect persisted state', async () => {
  const created = await api('/api/conversations', {
    method: 'POST',
    body: JSON.stringify({ title: 'Java Streams Study', personalityMode: 'developer' }),
  });
  assert.equal(created.status, 201);
  conversationId = created.json.conversation.id;

  const list = await api('/api/conversations');
  assert.equal(list.status, 200);
  assert.equal(list.json.conversations.length, 1);

  const renamed = await api(`/api/conversations/${conversationId}`, {
    method: 'PATCH',
    body: JSON.stringify({ title: 'Java 21 Streams Deep Dive', pinned: true }),
  });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.json.conversation.title, 'Java 21 Streams Deep Dive');
  assert.equal(renamed.json.conversation.pinned, true);

  const dash = await api('/api/dashboard');
  assert.equal(dash.status, 200);
  assert.equal(dash.json.counts.conversations, 1);
  assert.equal(dash.json.status.aiConfigured, false);
});

test('settings encrypt API keys and never expose raw secret', async () => {
  const secretKey = 'sk-test-super-secret-value-9876';
  const updated = await api('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({
      assistantName: 'JARVIS Prime',
      provider: {
        preset: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: secretKey,
      },
    }),
  });

  assert.equal(updated.status, 200);
  assert.equal(updated.json.user.assistantName, 'JARVIS Prime');
  assert.equal(updated.json.provider.hasApiKey, true);
  assert.equal(updated.json.provider.apiKeyLastFour, '9876');
  assert.equal(updated.text.includes(secretKey), false);

  const rawRow = await prisma.assistantConfiguration.findFirst();
  assert.notEqual(rawRow.encryptedApiKey, secretKey);

  // Clear key so stream honesty test triggers MISSING_API_KEY
  await api('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ provider: { clearApiKey: true } }),
  });
});

test('chat stream reports honest error when AI provider key is missing (no fake replies)', async () => {
  const res = await fetch(`${baseUrl}/api/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: sessionCookie,
    },
    body: JSON.stringify({
      conversationId,
      message: 'Explain HashMap internals in Java.',
    }),
  });
  assert.equal(res.status, 200);
  const sseText = await res.text();
  assert.match(sseText, /event: meta/);
  assert.match(sseText, /event: error/);
  assert.match(sseText, /MISSING_API_KEY/);

  const detail = await api(`/api/conversations/${conversationId}`);
  assert.equal(detail.json.conversation.messages.length, 2);
  userMessageId = detail.json.conversation.messages[0].id;
});

test('message editing updates content and can truncate subsequent turns', async () => {
  const edited = await api(`/api/messages/${userMessageId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      content: 'Explain ConcurrentHashMap internals in Java.',
      truncateAfter: true,
    }),
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.json.message.content, 'Explain ConcurrentHashMap internals in Java.');

  const detail = await api(`/api/conversations/${conversationId}`);
  assert.equal(detail.json.conversation.messages.length, 1);
});

test('data export works and logout revokes session', async () => {
  const exp = await api('/api/export');
  assert.equal(exp.status, 200);
  assert.equal(exp.json.conversations.length, 1);

  const logout = await api('/api/auth/logout', { method: 'POST' });
  assert.equal(logout.status, 200);

  const afterLogout = await api('/api/conversations');
  assert.equal(afterLogout.status, 401);
});

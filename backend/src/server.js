import http from 'node:http';
import { WebSocketServer } from 'ws';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/db.js';
import { logger } from './utils/logger.js';

const app = createApp();
const server = http.createServer(app);

// WebSocket endpoint scaffolded for real-time voice/automation status (Phases 3 & 6)
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (socket) => {
  socket.send(
    JSON.stringify({
      type: 'connected',
      service: 'jarvis-ws',
      phase: 1,
      timestamp: new Date().toISOString(),
    }),
  );
  socket.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ping') {
        socket.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
      }
    } catch {
      socket.send(JSON.stringify({ type: 'error', message: 'Invalid JSON frame.' }));
    }
  });
});

const HOST = process.env.HOST || '0.0.0.0';
server.listen(env.port, HOST, () => {
  logger.info(`JARVIS server listening on http://${HOST}:${env.port}`);
  logger.info(`WebSocket endpoint ready on ws://${HOST}:${env.port}/ws`);
});

async function shutdown(signal) {
  logger.info(`Shutting down gracefully (${signal})...`);
  wss.close();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

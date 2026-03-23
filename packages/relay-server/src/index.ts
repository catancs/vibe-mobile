import Fastify from 'fastify';
import { PrismaClient } from '@prisma/client';
import { Server as SocketIOServer } from 'socket.io';
import 'dotenv/config';
import { sessionsRoutes } from './routes/sessions.js';
import { pushTokensRoutes } from './routes/push-tokens.js';

declare module 'fastify' {
  interface FastifyInstance {
    prisma: PrismaClient;
    io: SocketIOServer;
  }
}

export async function buildApp(opts: { testing?: boolean } = {}) {
  const app = Fastify({ logger: !opts.testing });

  const prisma = new PrismaClient({
    datasources: { db: { url: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? 'file:./test.db' } }
  });

  app.decorate('prisma', prisma);
  app.addHook('onClose', async () => { await prisma.$disconnect(); });

  // Decorate io with a minimal mock for testing (real io added in server start)
  const mockIo = { to: () => ({ emit: () => {} }) } as any;
  app.decorate('io', mockIo);

  await app.register(sessionsRoutes);
  await app.register(pushTokensRoutes);

  return app;
}

const isMainModule = process.argv[1] &&
  (process.argv[1].endsWith('/index.ts') || process.argv[1].endsWith('/index.js'));

if (isMainModule) {
  const { Server: SocketIOServer } = await import('socket.io');
  const { registerSessionSocket } = await import('./sockets/session.js');
  const { registerUserSocket } = await import('./sockets/user.js');

  const app = await buildApp();
  await app.ready();

  const io = new SocketIOServer(app.server, { path: '/v1/updates', cors: { origin: '*' } });
  app.io = io;

  registerSessionSocket(io);
  registerUserSocket(io);

  await app.listen({ port: Number(process.env.PORT ?? 3001), host: '0.0.0.0' });
  console.log(`Relay server running on port ${process.env.PORT ?? 3001}`);
}

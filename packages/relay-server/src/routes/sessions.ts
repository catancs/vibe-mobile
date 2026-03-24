import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { requireAuth, extractUserId } from '../auth.js';

const CreateSessionBody = z.object({
  encryptedDataKey: z.string(),
  workdir: z.string().optional(),
});

const PostMessageBody = z.object({
  seq: z.number(),
  role: z.enum(['agent', 'user', 'system']),
  content: z.object({ t: z.literal('encrypted'), c: z.string() }),
});

export async function sessionsRoutes(app: FastifyInstance) {
  app.get('/v1/sessions/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const session = await app.prisma.session.findUnique({
      where: { id },
      select: { id: true, encryptedDataKey: true, workdir: true, createdAt: true },
    });
    if (!session) return reply.code(404).send({ error: 'Session not found' });
    return { sessionId: session.id, encryptedDataKey: session.encryptedDataKey, workdir: session.workdir };
  });

  app.post('/v1/sessions', { preHandler: requireAuth }, async (req, reply) => {
    const userId = extractUserId(req)!;
    const { encryptedDataKey, workdir } = CreateSessionBody.parse(req.body);
    const session = await app.prisma.session.create({
      data: { id: nanoid(), userId, encryptedDataKey, workdir },
    });
    return reply.code(201).send({ sessionId: session.id, encryptedDataKey });
  });

  app.get('/v1/sessions/:id/messages', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const { after_seq } = req.query as { after_seq?: string };
    const messages = await app.prisma.message.findMany({
      where: { sessionId: id, seq: { gt: Number(after_seq ?? -1) } },
      orderBy: { seq: 'asc' },
    });
    return { messages };
  });

  app.post('/v1/sessions/:id/messages', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = PostMessageBody.parse(req.body);
    const count = await app.prisma.message.count({ where: { sessionId: id } });
    const message = await app.prisma.message.create({
      data: { sessionId: id, seq: body.seq ?? count, role: body.role, content: body.content },
    });
    app.io.to(`session:${id}`).emit('update', { sessionId: id, seq: message.seq });
    app.io.of('/user').to(`user:${id}`).emit('update', { sessionId: id, seq: message.seq });
    return reply.code(201).send({ id: message.id, seq: message.seq });
  });
}

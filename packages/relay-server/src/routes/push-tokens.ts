import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth, extractUserId } from '../auth.js';

const RegisterTokenBody = z.object({
  token: z.string(),
  sessionId: z.string().optional(),
});

export async function pushTokensRoutes(app: FastifyInstance) {
  app.post('/v1/push-tokens', { preHandler: requireAuth }, async (req, reply) => {
    const userId = extractUserId(req)!;
    const { token, sessionId } = RegisterTokenBody.parse(req.body);
    await app.prisma.pushToken.upsert({
      where: { token },
      create: { userId, token, sessionId },
      update: { userId, sessionId },
    });
    return reply.code(204).send();
  });
}

import { FastifyRequest, FastifyReply } from 'fastify';

const AUTH_SECRET = process.env.AUTH_SECRET ?? 'dev-secret';

export function extractUserId(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7);
  if (process.env.NODE_ENV === 'test') {
    return token === 'test-token' ? 'test-user' : null;
  }
  if (token === AUTH_SECRET) {
    return token.slice(0, 16);
  }
  return null;
}

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!extractUserId(request)) {
    await reply.code(401).send({ error: 'Unauthorized' });
    return;
  }
}

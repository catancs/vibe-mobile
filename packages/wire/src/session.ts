import { z } from 'zod';

export const SessionEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), sessionId: z.string(), workdir: z.string().optional() }),
  z.object({ type: z.literal('turn-start') }),
  z.object({ type: z.literal('turn-end') }),
  z.object({ type: z.literal('stop'), reason: z.string().optional() }),
  z.object({ type: z.literal('text'), content: z.string() }),
  z.object({ type: z.literal('tool-call-start'), tool: z.string(), input: z.unknown() }),
  z.object({ type: z.literal('tool-call-end'), tool: z.string(), output: z.unknown() }),
  z.object({ type: z.literal('file'), path: z.string(), diff: z.string().optional() }),
  z.object({ type: z.literal('permission-request'), requestId: z.string(), tool: z.string(), input: z.unknown() }),
  z.object({ type: z.literal('permission-response'), requestId: z.string(), approved: z.boolean() }),
]);
export type SessionEvent = z.infer<typeof SessionEventSchema>;

export const SessionMessageSchema = z.object({
  id: z.string(),
  time: z.number(),
  role: z.enum(['user', 'agent', 'system']),
  sessionId: z.string(),
  content: z.union([
    SessionEventSchema,
    z.object({ t: z.literal('encrypted'), c: z.string() }),
  ]),
});
export type SessionMessage = z.infer<typeof SessionMessageSchema>;

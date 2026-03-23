import { z } from 'zod';

// ACP message types matching vibe-acp stdio JSON-RPC protocol
export const ACPMessageTypeSchema = z.enum([
  'message',
  'reasoning',
  'thinking',
  'tool-call',
  'tool-result',
  'file-edit',
  'terminal-output',
  'task_started',
  'task_complete',
  'turn_aborted',
  'permission-request',
  'token_count',
]);
export type ACPMessageType = z.infer<typeof ACPMessageTypeSchema>;

export const ACPMessageDataSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message'), role: z.enum(['user', 'assistant']), content: z.string() }),
  z.object({ type: z.literal('reasoning'), content: z.string() }),
  z.object({ type: z.literal('thinking'), content: z.string() }),
  z.object({ type: z.literal('tool-call'), tool: z.string(), input: z.unknown() }),
  z.object({ type: z.literal('tool-result'), tool: z.string(), output: z.unknown(), error: z.boolean().optional() }),
  z.object({ type: z.literal('file-edit'), path: z.string(), diff: z.string().optional() }),
  z.object({ type: z.literal('terminal-output'), content: z.string() }),
  z.object({ type: z.literal('task_started'), sessionId: z.string() }),
  z.object({ type: z.literal('task_complete'), sessionId: z.string() }),
  z.object({ type: z.literal('turn_aborted'), reason: z.string().optional() }),
  z.object({ type: z.literal('permission-request'), requestId: z.string(), tool: z.string(), input: z.unknown() }),
  z.object({ type: z.literal('token_count'), input: z.number(), output: z.number(), cost: z.number().optional() }),
]);
export type ACPMessageData = z.infer<typeof ACPMessageDataSchema>;

// Outgoing wire envelope (desktop-agent → relay-server → mobile)
export const WireMessageSchema = z.object({
  role: z.enum(['agent', 'user']),
  content: z.object({
    type: z.literal('acp'),
    provider: z.literal('mistral'),
    data: ACPMessageDataSchema,
  }),
  meta: z.object({ sentFrom: z.enum(['cli', 'mobile']) }).optional(),
});
export type WireMessage = z.infer<typeof WireMessageSchema>;

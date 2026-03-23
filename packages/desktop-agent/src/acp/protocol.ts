// ACP stdio JSON-RPC types for vibe-acp 2.6.2
// Protocol version: 1
// AGENT_METHODS use slash notation: session/new, session/prompt, etc.

export interface ACPRequest {
  jsonrpc: '2.0';
  id: number;
  method: string;
  params?: unknown;
}

export interface ACPResponse {
  jsonrpc: '2.0';
  id: number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface ACPNotification {
  jsonrpc: '2.0';
  method: string;
  params: unknown;
}

// vibe-acp may call US with a request (e.g. session/request_permission)
// We respond with this format
export interface ACPServerRequest {
  jsonrpc: '2.0';
  id: number;
  method: string;
  params: unknown;
}

export interface InitializeResult {
  protocolVersion: number;
  agentInfo: { name: string; version: string; title?: string };
  agentCapabilities: unknown;
}

// session/new params
export interface NewSessionParams {
  cwd: string;
  mcpServers?: unknown[];
}

export interface NewSessionResult {
  sessionId: string;
  modes?: unknown;
  models?: unknown;
  configOptions?: unknown[];
}

// session/prompt params
export interface PromptParams {
  session_id: string;
  prompt: Array<{ type: 'text'; text: string }>;
}

export interface PermissionResponseResult {
  approved: boolean;
}

// session/update notification update payload
export type SessionUpdatePayload =
  | { sessionUpdate: 'agent_message_chunk'; content: { type: string; text: string } }
  | { sessionUpdate: 'user_message_chunk'; content: { type: string; text: string } }
  | { sessionUpdate: 'available_commands_update'; availableCommands: unknown[] }
  | { sessionUpdate: 'tool_call'; toolName: string; toolInput: unknown }
  | { sessionUpdate: 'tool_result'; toolName: string; toolResult: unknown; isError?: boolean }
  | { sessionUpdate: string; [key: string]: unknown }; // catch-all

// Full session/update notification params
export interface SessionUpdateParams {
  sessionId: string;
  update: SessionUpdatePayload;
}

// session/request_permission — vibe-acp calls this ON US when it needs tool approval
export interface PermissionRequestParams {
  sessionId: string;
  toolCall: { name: string; input: unknown };
  options?: unknown[];
}

// ACP stdio JSON-RPC types for vibe-acp
// Based on agent-client-protocol v0.8.1 + mistralai/mistral-vibe vibe/acp/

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

export interface InitializeResult {
  protocolVersion: string;
  serverInfo: { name: string; version: string };
}

export interface NewSessionParams {
  workdir?: string;
  agentProfile?: string;
}

export interface NewSessionResult {
  sessionId: string;
}

export interface PromptParams {
  sessionId: string;
  text: string;
}

export interface PermissionResponseParams {
  requestId: string;
  approved: boolean;
}

export type SessionUpdateEvent =
  | { type: 'message'; role: 'assistant'; content: string }
  | { type: 'reasoning'; content: string }
  | { type: 'tool-call'; tool: string; input: unknown }
  | { type: 'tool-result'; tool: string; output: unknown; error?: boolean }
  | { type: 'file-edit'; path: string; diff?: string }
  | { type: 'terminal-output'; content: string }
  | { type: 'permission-request'; requestId: string; tool: string; input: unknown }
  | { type: 'task_complete'; sessionId: string }
  | { type: 'turn_aborted'; reason?: string };

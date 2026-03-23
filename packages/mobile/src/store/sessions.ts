import { create } from 'zustand';
import type { SessionEvent } from '@vibe-mobile/wire';

export interface DecryptedMessage {
  id: string;
  time: number;
  role: 'user' | 'agent' | 'system';
  event: SessionEvent;
}

export interface SessionState {
  sessionId: string | null;
  relayUrl: string;
  userToken: string;
  dataKey: Uint8Array | null;
  messages: DecryptedMessage[];
  agentStatus: 'idle' | 'running' | 'waiting-permission';
  pendingPermission: { requestId: string; tool: string; input: unknown } | null;

  setSession: (id: string, dataKey: Uint8Array, relayUrl: string, token: string) => void;
  addMessage: (msg: DecryptedMessage) => void;
  setAgentStatus: (status: SessionState['agentStatus']) => void;
  setPendingPermission: (p: SessionState['pendingPermission']) => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  sessionId: null,
  relayUrl: '',
  userToken: '',
  dataKey: null,
  messages: [],
  agentStatus: 'idle',
  pendingPermission: null,

  setSession: (id, dataKey, relayUrl, token) =>
    set({ sessionId: id, dataKey, relayUrl, userToken: token, messages: [] }),
  addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),
  setAgentStatus: (status) => set({ agentStatus: status }),
  setPendingPermission: (p) => set({ pendingPermission: p }),
}));

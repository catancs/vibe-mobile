import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SessionEvent } from '@vibe-mobile/wire';
import type { ConnectionStatus } from '../socket/client';

const SAVED_SESSIONS_KEY = '@vibe-mobile/saved-sessions';

export interface DecryptedMessage {
  id: string;
  time: number;
  role: 'user' | 'agent' | 'system';
  event: SessionEvent;
}

export interface SavedSession {
  id: string;
  relayUrl: string;
  userToken: string;
  dataKeyHex: string;
  secretKeyHex: string;
  lastConnected: number;
}

export interface SessionState {
  sessionId: string | null;
  relayUrl: string;
  userToken: string;
  dataKey: Uint8Array | null;
  messages: DecryptedMessage[];
  agentStatus: 'idle' | 'running' | 'waiting-permission';
  pendingPermission: { requestId: string; tool: string; input: unknown } | null;
  connectionStatus: ConnectionStatus;
  savedSessions: SavedSession[];

  setSession: (id: string, dataKey: Uint8Array, relayUrl: string, token: string, secretKeyHex?: string) => void;
  addMessage: (msg: DecryptedMessage) => void;
  setAgentStatus: (status: SessionState['agentStatus']) => void;
  setPendingPermission: (p: SessionState['pendingPermission']) => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  loadSessions: () => Promise<void>;
  saveSession: (session: SavedSession) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
}

export const useSessionStore = create<SessionState>((set, get) => ({
  sessionId: null,
  relayUrl: '',
  userToken: '',
  dataKey: null,
  messages: [],
  agentStatus: 'idle',
  pendingPermission: null,
  connectionStatus: 'disconnected',
  savedSessions: [],

  setSession: (id, dataKey, relayUrl, token, secretKeyHex) => {
    set({ sessionId: id, dataKey, relayUrl, userToken: token, messages: [] });
    // Persist session if secretKeyHex provided
    if (secretKeyHex) {
      const dataKeyHex = Buffer.from(dataKey).toString('hex');
      get().saveSession({
        id,
        relayUrl,
        userToken: token,
        dataKeyHex,
        secretKeyHex,
        lastConnected: Date.now(),
      });
    }
  },

  addMessage: (msg) =>
    set((s) => {
      // Deduplicate by id
      if (s.messages.some((m) => m.id === msg.id)) return s;
      // Aggregate consecutive agent text chunks into a single bubble
      if (msg.role === 'agent' && msg.event.type === 'text') {
        const last = s.messages[s.messages.length - 1];
        if (last && last.role === 'agent' && last.event.type === 'text') {
          const merged = { ...last, event: { ...last.event, content: (last.event.content ?? '') + (msg.event.content ?? '') } };
          return { messages: [...s.messages.slice(0, -1), merged] };
        }
      }
      return { messages: [...s.messages, msg] };
    }),

  setAgentStatus: (status) => set({ agentStatus: status }),
  setPendingPermission: (p) => set({ pendingPermission: p }),
  setConnectionStatus: (status) => set({ connectionStatus: status }),

  loadSessions: async () => {
    try {
      const raw = await AsyncStorage.getItem(SAVED_SESSIONS_KEY);
      if (raw) {
        const sessions: SavedSession[] = JSON.parse(raw);
        set({ savedSessions: sessions });
      }
    } catch (err) {
      console.error('[store] Failed to load saved sessions:', err);
    }
  },

  saveSession: async (session) => {
    try {
      const current = get().savedSessions;
      // Replace existing or add new
      const filtered = current.filter((s) => s.id !== session.id);
      const updated = [session, ...filtered];
      await AsyncStorage.setItem(SAVED_SESSIONS_KEY, JSON.stringify(updated));
      set({ savedSessions: updated });
    } catch (err) {
      console.error('[store] Failed to save session:', err);
    }
  },

  deleteSession: async (id) => {
    try {
      const current = get().savedSessions;
      const updated = current.filter((s) => s.id !== id);
      await AsyncStorage.setItem(SAVED_SESSIONS_KEY, JSON.stringify(updated));
      set({ savedSessions: updated });
    } catch (err) {
      console.error('[store] Failed to delete session:', err);
    }
  },
}));

import { io, Socket } from 'socket.io-client';
import { useSessionStore } from '../store/sessions';

export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected';

let socket: Socket | null = null;
let currentSessionId: string | null = null;

export function getSocket(relayUrl: string, sessionId: string, token: string): Socket {
  // Return existing socket only if it's for the same session and connected
  if (socket?.connected && currentSessionId === sessionId) return socket;

  // Clean up old socket if switching sessions
  if (socket) {
    socket.disconnect();
    socket = null;
  }

  currentSessionId = sessionId;
  const store = useSessionStore.getState();

  socket = io(`${relayUrl}/user`, {
    path: '/v1/updates',
    auth: { sessionId, token },
    transports: ['websocket'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 30000,
    reconnectionAttempts: Infinity,
  });

  store.setConnectionStatus('connecting');

  socket.on('connect', () => {
    useSessionStore.getState().setConnectionStatus('connected');
  });

  socket.on('disconnect', (reason) => {
    console.log(`[socket] Disconnected: ${reason}`);
    useSessionStore.getState().setConnectionStatus('disconnected');
  });

  socket.on('connect_error', (err) => {
    console.error(`[socket] Connection error: ${err.message}`);
    useSessionStore.getState().setConnectionStatus('disconnected');
  });

  socket.io.on('reconnect_attempt', () => {
    useSessionStore.getState().setConnectionStatus('connecting');
  });

  socket.io.on('reconnect', () => {
    useSessionStore.getState().setConnectionStatus('connected');
    // Trigger reconnect callbacks
    for (const cb of reconnectCallbacks) {
      cb();
    }
  });

  return socket;
}

const reconnectCallbacks: Array<() => void> = [];

export function onReconnect(cb: () => void): () => void {
  reconnectCallbacks.push(cb);
  return () => {
    const idx = reconnectCallbacks.indexOf(cb);
    if (idx >= 0) reconnectCallbacks.splice(idx, 1);
  };
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
  currentSessionId = null;
  reconnectCallbacks.length = 0;
  useSessionStore.getState().setConnectionStatus('disconnected');
}

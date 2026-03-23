import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;

export function getSocket(relayUrl: string, sessionId: string, token: string): Socket {
  if (socket?.connected) return socket;
  socket = io(`${relayUrl}/user`, {
    path: '/v1/updates',
    auth: { sessionId, token },
    reconnection: true,
  });
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

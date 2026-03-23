import { io, Socket } from 'socket.io-client';

export function connectSessionSocket(relayUrl: string, sessionId: string, token: string): Socket {
  return io(`${relayUrl}/session`, {
    path: '/v1/updates',
    auth: { sessionId, token },
    reconnection: true,
    reconnectionDelay: 2000,
  });
}

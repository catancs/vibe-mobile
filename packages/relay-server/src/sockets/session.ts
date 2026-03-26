import { Server } from 'socket.io';

export function registerSessionSocket(io: Server) {
  const sessionNs = io.of('/session');

  sessionNs.on('connection', (socket) => {
    const { sessionId, token } = socket.handshake.auth as { sessionId: string; token: string };
    const authSecret = process.env.AUTH_SECRET ?? 'dev-secret';
    console.log(`[session-socket] Connection attempt for session ${sessionId}, auth ${token ? 'provided' : 'missing'}, match: ${token === authSecret}`);
    if (!sessionId || token !== authSecret) {
      console.log(`[session-socket] Auth failed for session ${sessionId}, disconnecting`);
      socket.disconnect();
      return;
    }

    console.log(`[session-socket] Desktop agent connected for session ${sessionId}`);
    socket.join(`session:${sessionId}`);

    // CLI sends agent state updates to mobile
    socket.on('agent-state', (data: { sessionId: string; controlledBy: 'cli' | 'mobile'; status: string }) => {
      io.of('/user').to(`user:${data.sessionId}`).emit('agent-state', data);
    });

    // CLI sends permission requests to mobile
    socket.on('permission-request', (data: { requestId: string; tool: string; input: unknown; sessionId: string }) => {
      io.of('/user').to(`user:${data.sessionId}`).emit('permission-request', data);
    });

    // Permission responses from mobile → forwarded back to CLI
    socket.on('permission-response', (data: { requestId: string; approved: boolean }) => {
      sessionNs.to(`session:${sessionId}`).emit('permission-response', data);
    });
  });
}

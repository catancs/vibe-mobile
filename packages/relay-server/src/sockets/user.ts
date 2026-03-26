import { Server } from 'socket.io';

export function registerUserSocket(io: Server) {
  const userNs = io.of('/user');

  userNs.on('connection', (socket) => {
    const { sessionId, token } = socket.handshake.auth as { sessionId: string; token: string };
    const authSecret = process.env.AUTH_SECRET ?? 'dev-secret';
    if (!sessionId || token !== authSecret) {
      console.log(`[user-socket] Auth failed for session ${sessionId}, disconnecting`);
      socket.disconnect();
      return;
    }

    console.log(`[user-socket] Mobile connected for session ${sessionId}`);
    socket.join(`user:${sessionId}`);

    // Mobile sends a new user message → forward to CLI session socket
    socket.on('user-message', (data: { sessionId: string; content: { t: 'encrypted'; c: string } }) => {
      const sessionRoom = io.of('/session').adapter.rooms.get(`session:${data.sessionId}`);
      console.log(`[user-socket] user-message received for session ${data.sessionId}, session-socket clients: ${sessionRoom?.size ?? 0}`);
      io.of('/session').to(`session:${data.sessionId}`).emit('user-message', data);
    });

    // Mobile sends permission response → forward to CLI session socket
    socket.on('permission-response', (data: { requestId: string; approved: boolean }) => {
      io.of('/session').to(`session:${sessionId}`).emit('permission-response', data);
    });
  });
}

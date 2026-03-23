import { Server } from 'socket.io';

export function registerUserSocket(io: Server) {
  const userNs = io.of('/user');

  userNs.on('connection', (socket) => {
    const { sessionId } = socket.handshake.auth as { sessionId: string };
    if (!sessionId) { socket.disconnect(); return; }

    socket.join(`user:${sessionId}`);

    // Mobile sends a new user message → forward to CLI session socket
    socket.on('user-message', (data: { sessionId: string; content: { t: 'encrypted'; c: string } }) => {
      io.of('/session').to(`session:${data.sessionId}`).emit('user-message', data);
    });
  });
}

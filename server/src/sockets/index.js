import { Server } from 'socket.io';
import cookieParser from 'cookie-parser';
import { authorizeWorkspace } from '../services/workspace.service.js';
import { objectId } from '../validators/schemas.js';
import { AppError, publicError } from '../utils/errors.js';
import { z } from 'zod';

const payloadSchema = z.object({ workspaceId: objectId }).strict();

export function attachSockets(httpServer, app, config) {
  const io = new Server(httpServer, {
    cors: { origin: config.clientOrigin, credentials: true },
    allowRequest: (req, done) => done(null, req.headers.origin === config.clientOrigin),
    maxHttpBufferSize: 32 * 1024,
  });
  app.locals.io = io;
  const auth = app.locals.auth;
  io.use(async (socket, next) => {
    try {
      cookieParser()(socket.request, {}, () => {});
      socket.data.token = socket.request.cookies[config.cookieName];
      socket.data.auth = await auth.authenticate(socket.data.token);
      next();
    } catch {
      next(new Error('Authentication required.'));
    }
  });
  io.on('connection', (socket) => {
    const identity = socket.data.auth;
    socket.join(`session:${identity.sessionId}`);
    socket.join(`user:${identity.user.id}`);
    const expiryTimer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, identity.expiresAt.getTime() - Date.now()),
    );
    expiryTimer.unref();
    let windowStart = Date.now();
    let count = 0;
    socket.use(async ([event, payload, ack], next) => {
      try {
        if (Date.now() - windowStart > 60000) {
          windowStart = Date.now();
          count = 0;
        }
        if (++count > 60) throw new AppError(429, 'RATE_LIMITED', 'Too many socket events.');
        if (
          !['workspace:join', 'workspace:leave'].includes(event) ||
          !payloadSchema.safeParse(payload).success
        )
          throw new AppError(400, 'INVALID_EVENT', 'Unsupported event or invalid payload.');
        socket.data.auth = await auth.authenticate(socket.data.token);
        await authorizeWorkspace(payload.workspaceId, socket.data.auth.user.id);
        next();
      } catch (error) {
        const safe = publicError(error);
        const response = { success: false, error: { code: safe.code, message: safe.message } };
        if (typeof ack === 'function') ack(response);
        else socket.emit('workspace:error', response.error);
        if (safe.status === 401) socket.disconnect(true);
      }
    });
    socket.on('workspace:join', async ({ workspaceId }, ack) => {
      try {
        // One active workspace per socket; future document rooms will be isolated too.
        for (const room of socket.rooms) if (room.startsWith('workspace:')) socket.leave(room);
        await socket.join(`workspace:${workspaceId}`);
        const access = await authorizeWorkspace(workspaceId, socket.data.auth.user.id);
        if (typeof ack === 'function')
          ack({ success: true, data: { role: access.membership.role } });
      } catch (error) {
        socket.leave(`workspace:${workspaceId}`);
        if (typeof ack === 'function') {
          const safe = publicError(error);
          ack({ success: false, error: { code: safe.code, message: safe.message } });
        }
      }
    });
    socket.on('workspace:leave', ({ workspaceId }, ack) => {
      socket.leave(`workspace:${workspaceId}`);
      if (typeof ack === 'function') ack({ success: true });
    });
    socket.on('disconnect', () => clearTimeout(expiryTimer));
  });
  return io;
}

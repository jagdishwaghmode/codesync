import { Server } from 'socket.io';
import cookieParser from 'cookie-parser';
import { authorizeWorkspace } from '../services/workspace.service.js';
import { objectId } from '../validators/schemas.js';
import { AppError, publicError } from '../utils/errors.js';
import { z } from 'zod';
import * as Y from 'yjs';
import {
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import {
  getFileDocument,
  reserveDocumentRevision,
  saveDocument,
} from '../services/file.service.js';
import { createMessage } from '../services/message.service.js';

const payloadSchema = z.object({ workspaceId: objectId }).strict();
const chatPayload = z
  .object({ workspaceId: objectId, content: z.string().trim().min(1).max(2000) })
  .strict();
const callPayload = z.object({ workspaceId: objectId }).strict();
const signalPayload = z
  .object({
    workspaceId: objectId,
    to: z.string().min(1).max(128),
    type: z.enum(['offer', 'answer', 'ice']),
    data: z.string().max(16000),
  })
  .strict();
const bytes = z.instanceof(Uint8Array).refine((value) => value.byteLength <= 256 * 1024);
const filePayload = z.object({ fileId: objectId, stateVector: bytes.optional() }).strict();
const binaryPayload = z.object({ fileId: objectId, update: bytes }).strict();
const fileRooms = new Map();
const openingDocuments = new Map();
const invalidatedFiles = new Set();

async function openDocument(fileId, io) {
  let entry = fileRooms.get(fileId);
  if (entry?.closing) {
    await entry.closePromise;
    return openDocument(fileId, io);
  }
  if (entry) {
    entry.io = io;
    return entry;
  }
  if (openingDocuments.has(fileId)) return openingDocuments.get(fileId);
  const opening = (async () => {
    const file = await import('../models/file.model.js').then(({ File }) =>
      File.findById(fileId).select('+documentState').lean(),
    );
    if (!file || file.type !== 'file' || invalidatedFiles.has(fileId)) return null;
    // Deletion may have committed while the database read was in flight.
    if (
      !(await (await import('../models/file.model.js')).File.exists({ _id: fileId, type: 'file' }))
    )
      return null;
    if (invalidatedFiles.has(fileId)) return null;
    const doc = new Y.Doc();
    if (file.documentState?.length) Y.applyUpdate(doc, new Uint8Array(file.documentState));
    const awareness = new (await import('y-protocols/awareness')).Awareness(doc);
    entry = {
      doc,
      awareness,
      timer: null,
      refs: 0,
      revision: file.documentRevision || 0,
      snapshotQueue: Promise.resolve(),
      awarenessBySocket: new Map(),
      io,
    };
    awareness.on('update', ({ added, updated, removed }, origin) => {
      const changed = [...added, ...updated, ...removed];
      if (!changed.length) return;
      if (typeof origin === 'string') {
        const owned = new Set(entry.awarenessBySocket.get(origin) || []);
        for (const client of [...added, ...updated]) owned.add(client);
        for (const client of removed) owned.delete(client);
        if (owned.size) entry.awarenessBySocket.set(origin, [...owned]);
        else entry.awarenessBySocket.delete(origin);
      }
      const payload = {
        fileId,
        update: encodeAwarenessUpdate(awareness, changed),
      };
      const room = `document:${fileId}`;
      if (typeof origin === 'string')
        io.to(room).except(origin).emit('document:awareness', payload);
      else io.to(room).emit('document:awareness', payload);
    });
    fileRooms.set(fileId, entry);
    return entry;
  })();
  openingDocuments.set(fileId, opening);
  try {
    return await opening;
  } finally {
    openingDocuments.delete(fileId);
    invalidatedFiles.delete(fileId);
  }
}

function evictWhenIdle(fileId, entry) {
  if (entry.refs > 0 || entry.closing) return;
  entry.closing = true;
  clearTimeout(entry.timer);
  entry.closePromise = (async () => {
    try {
      await persistSnapshot(fileId, entry);
    } catch (error) {
      if (error.code !== 'FILE_NOT_FOUND') console.error('Document snapshot failed:', error.name);
    }
    if (fileRooms.get(fileId) === entry) {
      fileRooms.delete(fileId);
      entry.doc.destroy();
      entry.awareness.destroy();
    }
  })();
}

function releaseDocument(socket, fileId, reason = 'leave') {
  const entry = fileRooms.get(fileId);
  const clients = entry?.awarenessBySocket.get(socket.id) || [];
  if (entry && clients.length) {
    removeAwarenessStates(entry.awareness, clients, reason);
    entry.io.to(`document:${fileId}`).emit('document:awareness', {
      fileId,
      update: encodeAwarenessUpdate(entry.awareness, clients),
    });
  }
  entry?.awarenessBySocket.delete(socket.id);
  socket.leave(`document:${fileId}`);
  const hadDocument = socket.data.documents?.delete(fileId);
  if (hadDocument && entry) {
    entry.refs = Math.max(0, entry.refs - 1);
    evictWhenIdle(fileId, entry);
  }
}

function persistSnapshot(fileId, entry) {
  clearTimeout(entry.timer);
  const revision = entry.revision;
  const state = Y.encodeStateAsUpdate(entry.doc);
  entry.snapshotQueue = entry.snapshotQueue
    .catch(() => {})
    .then(async () => {
      if (entry.revision !== revision) return false;
      return saveDocument(fileId, revision, state);
    });
  return entry.snapshotQueue;
}

function scheduleSnapshot(fileId, entry) {
  clearTimeout(entry.timer);
  entry.timer = setTimeout(async () => {
    try {
      await persistSnapshot(fileId, entry);
    } catch (error) {
      if (error.code === 'FILE_NOT_FOUND') {
        fileRooms.delete(fileId);
        entry.doc.destroy();
        entry.awareness.destroy();
        return;
      }
      console.error('Document snapshot failed:', error.name);
      scheduleSnapshot(fileId, entry);
    }
  }, 500);
  entry.timer.unref();
}

export function removeFileDocuments(fileIds, io) {
  for (const fileId of fileIds) {
    if (openingDocuments.has(fileId)) invalidatedFiles.add(fileId);
    const entry = fileRooms.get(fileId);
    if (entry) {
      clearTimeout(entry.timer);
      fileRooms.delete(fileId);
      entry.doc.destroy();
      entry.awareness.destroy();
    }
    io?.in(`document:${fileId}`).disconnectSockets(true);
  }
}

export function attachSockets(httpServer, app, config) {
  const io = new Server(httpServer, {
    cors: { origin: config.clientOrigin, credentials: true },
    allowRequest: (req, done) => done(null, req.headers.origin === config.clientOrigin),
    maxHttpBufferSize: 300 * 1024,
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
        const valid = event.startsWith('workspace:')
          ? payloadSchema.safeParse(payload).success
          : event === 'call:signal'
            ? signalPayload.safeParse(payload).success
            : ['call:join', 'call:leave'].includes(event)
              ? callPayload.safeParse(payload).success
              : event === 'chat:send'
                ? chatPayload.safeParse(payload).success
                : event === 'document:join'
                  ? filePayload.safeParse(payload).success
                  : ['document:leave'].includes(event)
                    ? z.object({ fileId: objectId }).strict().safeParse(payload).success
                    : ['document:update', 'document:awareness'].includes(event)
                      ? binaryPayload.safeParse(payload).success
                      : false;
        if (
          !valid ||
          ![
            'workspace:join',
            'workspace:leave',
            'chat:send',
            'call:join',
            'call:leave',
            'call:signal',
            'document:join',
            'document:leave',
            'document:update',
            'document:awareness',
          ].includes(event)
        )
          throw new AppError(400, 'INVALID_EVENT', 'Unsupported event or invalid payload.');
        socket.data.auth = await auth.authenticate(socket.data.token);
        if (event.startsWith('workspace:') || event === 'chat:send' || event.startsWith('call:'))
          await authorizeWorkspace(payload.workspaceId, socket.data.auth.user.id);
        else {
          const write = event === 'document:update';
          const { file } = await getFileDocument(payload.fileId, socket.data.auth.user.id, write);
          if (event !== 'document:join' && !socket.rooms.has(`document:${payload.fileId}`))
            throw new AppError(403, 'FORBIDDEN', 'Join this file before sending document events.');
          socket.data.fileWorkspace = socket.data.fileWorkspace || new Map();
          socket.data.fileWorkspace.set(payload.fileId, String(file.workspaceId));
        }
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
    socket.on('chat:send', async ({ workspaceId, content }, ack) => {
      try {
        const message = await createMessage(workspaceId, socket.data.auth.user.id, content);
        io.to(`workspace:${workspaceId}`).emit('chat:message', message);
        if (typeof ack === 'function') ack({ success: true, data: message });
      } catch (error) {
        const safe = publicError(error);
        if (typeof ack === 'function')
          ack({ success: false, error: { code: safe.code, message: safe.message } });
      }
    });
    socket.on('call:join', async ({ workspaceId }, ack) => {
      const room = `call:${workspaceId}`;
      const peers = await io.in(room).fetchSockets();
      if (peers.length >= 6) {
        ack?.({ success: false, error: { code: 'CALL_FULL', message: 'This call is full.' } });
        return;
      }
      socket.join(room);
      ack?.({
        success: true,
        data: peers.map((peer) => ({ id: peer.id, username: peer.data.auth.user.username })),
      });
      socket
        .to(room)
        .emit('call:peer-joined', { id: socket.id, username: socket.data.auth.user.username });
    });
    socket.on('call:leave', ({ workspaceId }, ack) => {
      const room = `call:${workspaceId}`;
      socket.leave(room);
      socket.to(room).emit('call:peer-left', { id: socket.id });
      ack?.({ success: true });
    });
    socket.on('call:signal', ({ workspaceId, to, type, data }, ack) => {
      const room = `call:${workspaceId}`;
      const target = io.sockets.sockets.get(to);
      if (!socket.rooms.has(room) || !target?.rooms.has(room) || to === socket.id) {
        ack?.({ success: false, error: { code: 'FORBIDDEN', message: 'Call peer unavailable.' } });
        return;
      }
      target.emit('call:signal', { from: socket.id, type, data });
      ack?.({ success: true });
    });
    socket.on('document:join', async ({ fileId, stateVector }, ack) => {
      try {
        const entry = await openDocument(fileId, io);
        if (!entry) throw new AppError(404, 'FILE_NOT_FOUND', 'File not found.');
        await socket.join(`document:${fileId}`);
        socket.data.documents = socket.data.documents || new Set();
        if (!socket.data.documents.has(fileId)) {
          socket.data.documents.add(fileId);
          entry.refs += 1;
        }
        const update = stateVector
          ? Y.encodeStateAsUpdate(entry.doc, new Uint8Array(stateVector))
          : Y.encodeStateAsUpdate(entry.doc);
        if (typeof ack === 'function') ack({ success: true, data: { state: update } });
      } catch (error) {
        const safe = publicError(error);
        if (typeof ack === 'function')
          ack({ success: false, error: { code: safe.code, message: safe.message } });
      }
    });
    socket.on('document:leave', async ({ fileId }, ack) => {
      releaseDocument(socket, fileId);
      if (typeof ack === 'function') ack({ success: true });
    });
    socket.on('document:update', ({ fileId, update }, ack) => {
      (async () => {
        const entry = await openDocument(fileId, io);
        if (!entry) throw new AppError(404, 'FILE_NOT_FOUND', 'File not found.');
        const revision = await reserveDocumentRevision(fileId);
        Y.applyUpdate(entry.doc, new Uint8Array(update), socket.id);
        entry.revision = Math.max(entry.revision, revision);
        scheduleSnapshot(fileId, entry);
        socket.to(`document:${fileId}`).emit('document:update', { fileId, update });
        if (typeof ack === 'function') ack({ success: true });
      })().catch((error) => {
        const safe = publicError(error);
        if (typeof ack === 'function')
          ack({ success: false, error: { code: safe.code, message: safe.message } });
      });
    });
    socket.on('document:awareness', ({ fileId, update }, ack) => {
      try {
        const entry = fileRooms.get(fileId);
        if (!entry) throw new AppError(404, 'FILE_NOT_FOUND', 'Document is not active.');
        applyAwarenessUpdate(entry.awareness, new Uint8Array(update), socket.id);
        if (typeof ack === 'function') ack({ success: true });
      } catch (error) {
        const safe = publicError(error);
        if (typeof ack === 'function')
          ack({ success: false, error: { code: safe.code, message: safe.message } });
      }
    });
    socket.on('disconnect', () => {
      for (const room of socket.rooms)
        if (room.startsWith('call:')) socket.to(room).emit('call:peer-left', { id: socket.id });
      clearTimeout(expiryTimer);
      for (const fileId of [...(socket.data.documents || [])])
        releaseDocument(socket, fileId, 'disconnect');
    });
  });
  return io;
}

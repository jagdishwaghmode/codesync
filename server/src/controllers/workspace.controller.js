import * as workspaces from '../services/workspace.service.js';
import * as invitations from '../services/invitation.service.js';
import * as files from '../services/file.service.js';
import { removeFileDocuments } from '../sockets/index.js';
import { File } from '../models/file.model.js';
import * as messages from '../services/message.service.js';
import * as executions from '../services/execution.service.js';

const send = (res, data, status = 200) => res.status(status).json({ success: true, data });
export function workspaceController(config) {
  return {
    list: async (req, res) =>
      send(res, await workspaces.listWorkspaces(req.auth.user.id, req.validated.query)),
    create: async (req, res) =>
      send(res, await workspaces.createWorkspace(req.auth.user.id, req.validated.body), 201),
    get: async (req, res) =>
      send(res, await workspaces.getWorkspace(req.params.id, req.auth.user.id)),
    update: async (req, res) =>
      send(
        res,
        await workspaces.updateWorkspace(req.params.id, req.auth.user.id, req.validated.body),
      ),
    delete: async (req, res) => {
      const fileIds = (await File.find({ workspaceId: req.params.id }).distinct('_id')).map(String);
      await workspaces.deleteWorkspace(req.params.id, req.auth.user.id);
      removeFileDocuments(fileIds, req.app.locals.io);
      req.app.locals.io?.in(`workspace:${req.params.id}`).disconnectSockets(true);
      res.status(204).end();
    },
    members: async (req, res) =>
      send(res, await workspaces.listMembers(req.params.id, req.auth.user.id)),
    leave: async (req, res) => {
      await workspaces.leaveWorkspace(req.params.id, req.auth.user.id);
      // Disconnect all tabs for this user so no stale room survives membership loss.
      req.app.locals.io?.in(`user:${req.auth.user.id}`).disconnectSockets(true);
      res.status(204).end();
    },
    invitations: async (req, res) =>
      send(res, await invitations.listInvitations(req.params.id, req.auth.user.id)),
    invite: async (req, res) =>
      send(
        res,
        await invitations.createInvitation(
          req.params.id,
          req.auth.user.id,
          req.validated.body,
          config.clientOrigin,
        ),
        201,
      ),
    revoke: async (req, res) => {
      await invitations.revokeInvitation(req.params.id, req.params.invitationId, req.auth.user.id);
      res.status(204).end();
    },
    files: async (req, res) => send(res, await files.listFiles(req.params.id, req.auth.user.id)),
    messages: async (req, res) =>
      send(res, await messages.listMessages(req.params.id, req.auth.user.id)),
    sendMessage: async (req, res) => {
      const message = await messages.createMessage(
        req.params.id,
        req.auth.user.id,
        req.validated.body.content,
      );
      req.app.locals.io?.to(`workspace:${req.params.id}`).emit('chat:message', message);
      send(res, message, 201);
    },
    runFile: async (req, res) =>
      send(
        res,
        await executions.runFile(req.params.id, req.auth.user.id, req.validated.body, config),
        201,
      ),
    createFile: async (req, res) => {
      const file = await files.createFile(req.params.id, req.auth.user.id, req.validated.body);
      req.app.locals.io?.in(`workspace:${req.params.id}`).emit('file:changed', file);
      send(res, file, 201);
    },
    renameFile: async (req, res) => {
      const file = await files.renameFile(req.params.fileId, req.auth.user.id, req.validated.body);
      req.app.locals.io?.in(`workspace:${file.workspaceId}`).emit('file:changed', file);
      send(res, file);
    },
    deleteFile: async (req, res) => {
      const result = await files.deleteFile(req.params.fileId, req.auth.user.id);
      removeFileDocuments(result.deletedIds, req.app.locals.io);
      req.app.locals.io?.in(`workspace:${result.workspaceId}`).emit('file:deleted', result);
      res.json({ success: true, data: result });
    },
    accept: async (req, res) =>
      send(res, await invitations.acceptInvitation(req.params.token, req.auth.user.id)),
  };
}

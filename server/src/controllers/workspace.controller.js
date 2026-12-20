import * as workspaces from '../services/workspace.service.js';
import * as invitations from '../services/invitation.service.js';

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
      await workspaces.deleteWorkspace(req.params.id, req.auth.user.id);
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
    accept: async (req, res) =>
      send(res, await invitations.acceptInvitation(req.params.token, req.auth.user.id)),
  };
}

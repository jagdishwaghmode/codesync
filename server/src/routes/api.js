import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authController } from '../controllers/auth.controller.js';
import { workspaceController } from '../controllers/workspace.controller.js';
import { requireAuth } from '../middleware/security.js';
import * as schema from '../validators/schemas.js';

export function apiRouter(auth, config) {
  const router = Router();
  const authenticate = requireAuth(auth, config);
  const account = authController(auth, config);
  const workspace = workspaceController(config);
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.authLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Try again later.' },
    },
  });
  const inviteLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: config.invitationLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many invitation requests. Try again later.' },
    },
  });
  router.post(
    '/auth/register',
    authLimiter,
    schema.validate({ body: schema.register }),
    account.register,
  );
  router.post('/auth/login', authLimiter, schema.validate({ body: schema.login }), account.login);
  router.get('/auth/me', authenticate, schema.validate(), account.me);
  router.post('/auth/logout', authenticate, schema.validate(), account.logout);
  router.use(authenticate);
  router.get('/workspaces', schema.validate({ query: schema.listQuery }), workspace.list);
  router.post('/workspaces', schema.validate({ body: schema.workspace }), workspace.create);
  router.get(
    '/workspaces/:id/files',
    schema.validate({ params: schema.idParams }),
    workspace.files,
  );
  router.post(
    '/workspaces/:id/files',
    schema.validate({ params: schema.idParams, body: schema.fileInput }),
    workspace.createFile,
  );
  router.get(
    '/workspaces/:id/messages',
    schema.validate({ params: schema.idParams }),
    workspace.messages,
  );
  router.post(
    '/workspaces/:id/messages',
    schema.validate({ params: schema.idParams, body: schema.chatMessage }),
    workspace.sendMessage,
  );
  router.post(
    '/workspaces/:id/executions',
    schema.validate({ params: schema.idParams, body: schema.executionInput }),
    workspace.runFile,
  );
  router.patch(
    '/files/:fileId',
    schema.validate({ params: schema.fileParams, body: schema.renameInput }),
    workspace.renameFile,
  );
  router.delete(
    '/files/:fileId',
    schema.validate({ params: schema.fileParams }),
    workspace.deleteFile,
  );
  router.get('/workspaces/:id', schema.validate({ params: schema.idParams }), workspace.get);
  router.patch(
    '/workspaces/:id',
    schema.validate({ params: schema.idParams, body: schema.workspacePatch }),
    workspace.update,
  );
  router.delete('/workspaces/:id', schema.validate({ params: schema.idParams }), workspace.delete);
  router.get(
    '/workspaces/:id/members',
    schema.validate({ params: schema.idParams }),
    workspace.members,
  );
  router.post(
    '/workspaces/:id/leave',
    schema.validate({ params: schema.idParams }),
    workspace.leave,
  );
  router.get(
    '/workspaces/:id/invitations',
    schema.validate({ params: schema.idParams }),
    workspace.invitations,
  );
  router.post(
    '/workspaces/:id/invitations',
    inviteLimiter,
    schema.validate({ params: schema.idParams, body: schema.invitation }),
    workspace.invite,
  );
  router.delete(
    '/workspaces/:id/invitations/:invitationId',
    schema.validate({ params: schema.revokeParams }),
    workspace.revoke,
  );
  router.post(
    '/invitations/:token/accept',
    inviteLimiter,
    schema.validate({ params: schema.tokenParams }),
    workspace.accept,
  );
  return router;
}

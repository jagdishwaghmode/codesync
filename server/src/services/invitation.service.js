import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { Invitation } from '../models/invitation.model.js';
import { WorkspaceMember } from '../models/workspace-member.model.js';
import { authorizeWorkspace, lockWorkspace, workspaceView } from './workspace.service.js';
import { AppError } from '../utils/errors.js';

const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const invitationView = (invitation) => ({
  id: String(invitation._id),
  role: invitation.role,
  expiresAt: invitation.expiresAt,
  revokedAt: invitation.revokedAt,
  createdAt: invitation.createdAt,
});
const unavailable = () =>
  new AppError(404, 'INVITATION_UNAVAILABLE', 'This invitation is invalid, expired, or revoked.');

export async function createInvitation(workspaceId, userId, input, clientOrigin) {
  const token = randomBytes(32).toString('hex');
  return mongoose.connection.transaction(async (session) => {
    await lockWorkspace(workspaceId, session);
    await authorizeWorkspace(workspaceId, userId, ['owner'], session);
    const [invitation] = await Invitation.create(
      [
        {
          workspaceId,
          createdBy: userId,
          tokenHash: hashToken(token),
          role: input.role,
          expiresAt: new Date(Date.now() + input.expiresInHours * 3600000),
        },
      ],
      { session },
    );
    return { ...invitationView(invitation), url: `${clientOrigin}/join/${token}` };
  });
}

export async function listInvitations(workspaceId, userId) {
  await authorizeWorkspace(workspaceId, userId, ['owner']);
  const invitations = await Invitation.find({
    workspaceId,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
    .sort({ createdAt: -1 })
    .limit(100);
  return invitations.map(invitationView);
}

export async function revokeInvitation(workspaceId, invitationId, userId) {
  await mongoose.connection.transaction(async (session) => {
    await lockWorkspace(workspaceId, session);
    await authorizeWorkspace(workspaceId, userId, ['owner'], session);
    const invitation = await Invitation.findOneAndUpdate(
      { _id: invitationId, workspaceId },
      { $set: { revokedAt: new Date() } },
      { session },
    );
    if (!invitation) throw unavailable();
  });
}

export async function acceptInvitation(token, userId) {
  const tokenHash = hashToken(token);
  const candidate = await Invitation.findOne({ tokenHash }).lean();
  if (!candidate) throw unavailable();
  return mongoose.connection.transaction(async (session) => {
    const workspace = await lockWorkspace(candidate.workspaceId, session);
    const invitation = await Invitation.findOne({
      tokenHash,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }).session(session);
    if (!invitation) throw unavailable();
    const membership = await WorkspaceMember.findOneAndUpdate(
      { workspaceId: workspace._id, userId },
      { $setOnInsert: { role: invitation.role, joinedAt: new Date() } },
      { returnDocument: 'after', upsert: true, session, runValidators: true },
    );
    return workspaceView(workspace, membership.role);
  });
}

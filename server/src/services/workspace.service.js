import mongoose from 'mongoose';
import { Workspace } from '../models/workspace.model.js';
import { WorkspaceMember } from '../models/workspace-member.model.js';
import { File } from '../models/file.model.js';
import { Message } from '../models/message.model.js';
import { Execution } from '../models/execution.model.js';
import { Invitation } from '../models/invitation.model.js';
import { AppError } from '../utils/errors.js';

const missing = () =>
  new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found or access unavailable.');
export const workspaceView = (workspace, role) => ({
  id: String(workspace._id),
  name: workspace.name,
  description: workspace.description,
  defaultLanguage: workspace.defaultLanguage,
  owner: String(workspace.owner),
  role,
  createdAt: workspace.createdAt,
  updatedAt: workspace.updatedAt,
});

export async function authorizeWorkspace(
  workspaceId,
  userId,
  roles = ['owner', 'editor', 'viewer'],
  session = null,
) {
  const membership = await WorkspaceMember.findOne({ workspaceId, userId }).session(session).lean();
  if (!membership) throw missing();
  const workspace = await Workspace.findById(workspaceId).session(session).lean();
  if (!workspace) throw missing();
  if (!roles.includes(membership.role))
    throw new AppError(403, 'FORBIDDEN', 'Your workspace role does not allow this action.');
  return { workspace, membership };
}

// Every membership/invitation/workspace mutation locks the same document first.
// Concurrent deletion/revocation then produces a write conflict and transaction retry.
export async function lockWorkspace(workspaceId, session) {
  const workspace = await Workspace.findOneAndUpdate(
    { _id: workspaceId },
    { $inc: { coordinationVersion: 1 } },
    { session, returnDocument: 'after', timestamps: false },
  );
  if (!workspace) throw missing();
  return workspace;
}

export async function createWorkspace(userId, input) {
  return mongoose.connection.transaction(async (session) => {
    const [workspace] = await Workspace.create([{ ...input, owner: userId }], { session });
    await WorkspaceMember.create([{ workspaceId: workspace._id, userId, role: 'owner' }], {
      session,
    });
    return workspaceView(workspace, 'owner');
  });
}

export async function listWorkspaces(userId, { page, limit, q, scope }) {
  const conditions = {};
  if (q)
    conditions['workspace.name'] = {
      $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      $options: 'i',
    };
  if (scope === 'owned') conditions.role = 'owner';
  if (scope === 'joined') conditions.role = { $ne: 'owner' };
  const [result] = await WorkspaceMember.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId) } },
    {
      $lookup: {
        from: Workspace.collection.name,
        localField: 'workspaceId',
        foreignField: '_id',
        as: 'workspace',
      },
    },
    { $unwind: '$workspace' },
    {
      $facet: {
        stats: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              owned: { $sum: { $cond: [{ $eq: ['$role', 'owner'] }, 1, 0] } },
            },
          },
        ],
        count: [{ $match: conditions }, { $count: 'value' }],
        items: [
          { $match: conditions },
          { $sort: { lastAccessedAt: -1, 'workspace.updatedAt': -1, _id: 1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $project: { workspace: 1, role: 1, lastAccessedAt: 1 } },
        ],
      },
    },
  ]);
  const stats = result.stats[0] || { total: 0, owned: 0 };
  const items = [];
  for (const item of result.items) {
    items.push({
      ...workspaceView(item.workspace, item.role),
      lastAccessedAt: item.lastAccessedAt,
      memberCount: await WorkspaceMember.countDocuments({ workspaceId: item.workspace._id }),
    });
  }
  return {
    items,
    page,
    limit,
    matched: result.count[0]?.value || 0,
    stats: { total: stats.total, owned: stats.owned, joined: stats.total - stats.owned },
  };
}

export async function getWorkspace(workspaceId, userId) {
  const { workspace, membership } = await authorizeWorkspace(workspaceId, userId);
  await WorkspaceMember.updateOne(
    { _id: membership._id },
    { $set: { lastAccessedAt: new Date() } },
  );
  return workspaceView(workspace, membership.role);
}

export async function updateWorkspace(workspaceId, userId, input) {
  return mongoose.connection.transaction(async (session) => {
    await lockWorkspace(workspaceId, session);
    await authorizeWorkspace(workspaceId, userId, ['owner'], session);
    const workspace = await Workspace.findByIdAndUpdate(
      workspaceId,
      { $set: input },
      { returnDocument: 'after', runValidators: true, session },
    );
    return workspaceView(workspace, 'owner');
  });
}

export async function deleteWorkspace(workspaceId, userId) {
  await mongoose.connection.transaction(async (session) => {
    await lockWorkspace(workspaceId, session);
    await authorizeWorkspace(workspaceId, userId, ['owner'], session);
    // Operations sharing a transaction session must be sequential.
    for (const model of [WorkspaceMember, File, Message, Execution, Invitation])
      await model.deleteMany({ workspaceId }, { session });
    await Workspace.deleteOne({ _id: workspaceId }, { session });
  });
}

export async function leaveWorkspace(workspaceId, userId) {
  await mongoose.connection.transaction(async (session) => {
    await lockWorkspace(workspaceId, session);
    const { membership } = await authorizeWorkspace(workspaceId, userId, undefined, session);
    if (membership.role === 'owner')
      throw new AppError(
        409,
        'OWNER_CANNOT_LEAVE',
        'Owners must delete the workspace instead of leaving it.',
      );
    await WorkspaceMember.deleteOne({ _id: membership._id }, { session });
  });
}

export async function listMembers(workspaceId, userId) {
  await authorizeWorkspace(workspaceId, userId);
  const members = await WorkspaceMember.find({ workspaceId })
    .populate('userId', 'username avatar')
    .sort({ joinedAt: 1 })
    .lean();
  return members.map((member) => ({
    userId: String(member.userId?._id || ''),
    username: member.userId?.username || 'Deleted user',
    avatar: member.userId?.avatar || '',
    role: member.role,
    joinedAt: member.joinedAt,
  }));
}

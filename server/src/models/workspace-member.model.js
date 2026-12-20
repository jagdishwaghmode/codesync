import mongoose from 'mongoose';

const workspaceMemberSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, required: true, enum: ['owner', 'editor', 'viewer'] },
    joinedAt: { type: Date, default: Date.now },
    lastAccessedAt: { type: Date, default: null },
  },
  { timestamps: false },
);
workspaceMemberSchema.index({ workspaceId: 1, userId: 1 }, { unique: true });
workspaceMemberSchema.index({ userId: 1, workspaceId: 1 });
// Enforces at most one owner; creation still needs an atomic owner membership.
workspaceMemberSchema.index(
  { workspaceId: 1, role: 1 },
  { unique: true, partialFilterExpression: { role: 'owner' } },
);

export const WorkspaceMember = mongoose.model('WorkspaceMember', workspaceMemberSchema);

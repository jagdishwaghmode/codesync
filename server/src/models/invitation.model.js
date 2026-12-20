import mongoose from 'mongoose';

const invitationSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    role: { type: String, required: true, enum: ['editor', 'viewer'] },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
invitationSchema.index({ workspaceId: 1, revokedAt: 1, expiresAt: 1 });

export const Invitation = mongoose.model('Invitation', invitationSchema);

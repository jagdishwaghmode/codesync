import mongoose from 'mongoose';

const executionSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    fileId: { type: mongoose.Schema.Types.ObjectId, ref: 'File', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    language: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ['queued', 'running', 'completed', 'failed', 'disabled'],
    },
    executionTime: { type: Number, min: 0 },
    stdout: { type: String, maxlength: 20000, default: '' },
    stderr: { type: String, maxlength: 20000, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
executionSchema.index({ workspaceId: 1, createdAt: -1 });

export const Execution = mongoose.model('Execution', executionSchema);

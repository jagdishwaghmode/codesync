import mongoose from 'mongoose';

const workspaceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    coordinationVersion: { type: Number, default: 0, select: false },
    defaultLanguage: {
      type: String,
      required: true,
      default: 'javascript',
      enum: ['javascript', 'python', 'c', 'cpp', 'java', 'html', 'css', 'json'],
    },
  },
  { timestamps: true },
);

export const Workspace = mongoose.model('Workspace', workspaceSchema);

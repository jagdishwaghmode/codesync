import mongoose from 'mongoose';

const fileSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'File', default: null },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 255 },
    type: { type: String, required: true, enum: ['file', 'folder'] },
    language: { type: String, default: 'plaintext' },
    documentState: { type: Buffer, default: null },
    documentRevision: { type: Number, default: 0, min: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
fileSchema.index({ workspaceId: 1, parentId: 1, name: 1 }, { unique: true });

export const File = mongoose.model('File', fileSchema);

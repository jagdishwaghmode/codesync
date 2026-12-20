import mongoose from 'mongoose';
import { File } from '../models/file.model.js';
import { authorizeWorkspace, lockWorkspace } from './workspace.service.js';
import { AppError } from '../utils/errors.js';

const languages = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  py: 'python',
  c: 'c',
  h: 'c',
  cc: 'cpp',
  cpp: 'cpp',
  hpp: 'cpp',
  java: 'java',
  html: 'html',
  htm: 'html',
  css: 'css',
  json: 'json',
};
const namePattern = /^(?!\.|.*[. ]$)[^<>:"/\\|?*]{1,120}$/u;
export const fileView = (file) => ({
  id: String(file._id),
  workspaceId: String(file.workspaceId),
  parentId: file.parentId ? String(file.parentId) : null,
  name: file.name,
  type: file.type,
  language: file.language,
  createdAt: file.createdAt,
  updatedAt: file.updatedAt,
});
const missing = () => new AppError(404, 'FILE_NOT_FOUND', 'File not found or access unavailable.');

export async function listFiles(workspaceId, userId) {
  await authorizeWorkspace(workspaceId, userId);
  const files = await File.find({ workspaceId }).sort({ type: -1, name: 1, _id: 1 }).lean();
  return files.map(fileView);
}

export async function createFile(workspaceId, userId, input) {
  return mongoose.connection.transaction(async (session) => {
    await authorizeWorkspace(workspaceId, userId, ['owner', 'editor'], session);
    await lockWorkspace(workspaceId, session);
    if (!namePattern.test(input.name) || input.name.includes('..'))
      throw new AppError(400, 'INVALID_FILE_NAME', 'Choose a safe file or folder name.');
    if (
      input.parentId &&
      !(await File.exists({ _id: input.parentId, workspaceId, type: 'folder' }).session(session))
    )
      throw missing();
    const language =
      input.type === 'file'
        ? languages[input.name.split('.').at(-1).toLowerCase()] || 'plaintext'
        : 'plaintext';
    const [file] = await File.create([{ ...input, workspaceId, language, createdBy: userId }], {
      session,
    });
    return fileView(file);
  });
}

export async function renameFile(fileId, userId, input) {
  if (!namePattern.test(input.name) || input.name.includes('..'))
    throw new AppError(400, 'INVALID_FILE_NAME', 'Choose a safe file or folder name.');
  return mongoose.connection.transaction(async (session) => {
    const file = await File.findById(fileId).session(session);
    if (!file) throw missing();
    await authorizeWorkspace(file.workspaceId, userId, ['owner', 'editor'], session);
    await lockWorkspace(file.workspaceId, session);
    file.name = input.name;
    if (file.type === 'file')
      file.language = languages[input.name.split('.').at(-1).toLowerCase()] || 'plaintext';
    await file.save({ session });
    return fileView(file);
  });
}

export async function deleteFile(fileId, userId) {
  return mongoose.connection.transaction(async (session) => {
    const root = await File.findById(fileId).session(session).lean();
    if (!root) throw missing();
    await authorizeWorkspace(root.workspaceId, userId, ['owner', 'editor'], session);
    await lockWorkspace(root.workspaceId, session);
    const ids = [root._id];
    for (let index = 0; index < ids.length; index += 1) {
      const children = await File.find({ workspaceId: root.workspaceId, parentId: ids[index] })
        .select('_id')
        .session(session)
        .lean();
      ids.push(...children.map(({ _id }) => _id));
    }
    const result = await File.deleteMany(
      { workspaceId: root.workspaceId, _id: { $in: ids } },
      { session },
    );
    return {
      workspaceId: String(root.workspaceId),
      deletedIds: ids.map(String),
      count: result.deletedCount,
    };
  });
}

export async function getFileDocument(fileId, userId, write = false) {
  const file = await File.findById(fileId).select('+documentState').lean();
  if (!file || file.type !== 'file') throw missing();
  const { membership } = await authorizeWorkspace(
    file.workspaceId,
    userId,
    write ? ['owner', 'editor'] : undefined,
  );
  return { file, role: membership.role };
}

// Mark accepted Yjs changes before snapshotting. Snapshot writes only commit when
// their captured revision is still current, preventing an older snapshot winning a race.
export async function reserveDocumentRevision(fileId) {
  return mongoose.connection.transaction(async (session) => {
    const file = await File.findById(fileId).session(session).lean();
    if (!file || file.type !== 'file') throw missing();
    await lockWorkspace(file.workspaceId, session);
    const updated = await File.findOneAndUpdate(
      { _id: fileId, workspaceId: file.workspaceId, type: 'file' },
      { $inc: { documentRevision: 1 } },
      { session, returnDocument: 'after' },
    );
    if (!updated) throw missing();
    return updated.documentRevision;
  });
}

// Locking the workspace serializes snapshots with file/workspace deletion.
export async function saveDocument(fileId, revision, state) {
  return mongoose.connection.transaction(async (session) => {
    const file = await File.findById(fileId).session(session).lean();
    if (!file || file.type !== 'file') throw missing();
    await lockWorkspace(file.workspaceId, session);
    if ((file.documentRevision || 0) !== revision) return false;
    const result = await File.updateOne(
      { _id: fileId, workspaceId: file.workspaceId, type: 'file', documentRevision: revision },
      { $set: { documentState: Buffer.from(state) } },
      { session },
    );
    return result.modifiedCount === 1;
  });
}

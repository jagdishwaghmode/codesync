import mongoose from 'mongoose';
import { Execution } from '../models/execution.model.js';
import { File } from '../models/file.model.js';
import { AppError } from '../utils/errors.js';
import { authorizeWorkspace, lockWorkspace } from './workspace.service.js';
import { createExecutionProvider } from './execution-provider.js';

const executionView = (execution) => ({
  id: String(execution._id),
  workspaceId: String(execution.workspaceId),
  fileId: String(execution.fileId),
  language: execution.language,
  status: execution.status,
  executionTime: execution.executionTime,
  stdout: execution.stdout || '',
  stderr: execution.stderr || '',
  createdAt: execution.createdAt,
});

export async function runFile(workspaceId, userId, { fileId, source }, config) {
  const provider = createExecutionProvider(config);
  const initial = await mongoose.connection.transaction(async (session) => {
    await lockWorkspace(workspaceId, session);
    await authorizeWorkspace(workspaceId, userId, ['owner', 'editor'], session);
    const file = await File.findOne({ _id: fileId, workspaceId, type: 'file' }).session(session);
    if (!file) throw new AppError(404, 'FILE_NOT_FOUND', 'File not found or access unavailable.');
    const [execution] = await Execution.create(
      [{ workspaceId, fileId, userId, language: file.language, status: 'queued' }],
      { session },
    );
    return { execution, language: file.language };
  });
  if (!provider) {
    initial.execution.status = 'disabled';
    initial.execution.stderr = 'No remote execution provider is configured.';
    await initial.execution.save();
    return executionView(initial.execution);
  }
  try {
    const result = await provider.execute({ source, language: initial.language });
    initial.execution.set(result);
  } catch (error) {
    initial.execution.status = 'failed';
    initial.execution.stderr = error.message;
  }
  await initial.execution.save();
  return executionView(initial.execution);
}

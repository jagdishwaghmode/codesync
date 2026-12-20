import mongoose from 'mongoose';
import { User } from '../models/user.model.js';
import { Session } from '../models/session.model.js';
import { Workspace } from '../models/workspace.model.js';
import { WorkspaceMember } from '../models/workspace-member.model.js';
import { File } from '../models/file.model.js';
import { Invitation } from '../models/invitation.model.js';
import { Message } from '../models/message.model.js';
import { Execution } from '../models/execution.model.js';

export async function connectDatabase(uri) {
  mongoose.set('bufferCommands', false);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const topology = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!topology.setName && topology.msg !== 'isdbgrid') {
    await mongoose.disconnect();
    throw new Error('MongoDB must use a replica set for workspace transactions. See README.md.');
  }
  // Create required collections/indexes before starting transactions or accepting requests.
  for (const model of [
    User,
    Session,
    Workspace,
    WorkspaceMember,
    File,
    Invitation,
    Message,
    Execution,
  ])
    await model.init();
}

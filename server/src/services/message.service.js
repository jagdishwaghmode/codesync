import mongoose from 'mongoose';
import { Message } from '../models/message.model.js';
import { authorizeWorkspace, lockWorkspace } from './workspace.service.js';

const messageView = (message) => ({
  id: String(message._id),
  workspaceId: String(message.workspaceId),
  sender: {
    id: String(message.senderId?._id || message.senderId),
    username: message.senderId?.username || 'Member',
  },
  content: message.content,
  createdAt: message.createdAt,
});

export async function listMessages(workspaceId, userId, limit = 100) {
  await authorizeWorkspace(workspaceId, userId);
  const messages = await Message.find({ workspaceId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .populate('senderId', 'username')
    .lean();
  return messages.reverse().map(messageView);
}

export async function createMessage(workspaceId, userId, content) {
  const message = await mongoose.connection.transaction(async (session) => {
    await lockWorkspace(workspaceId, session);
    await authorizeWorkspace(workspaceId, userId, undefined, session);
    const [created] = await Message.create([{ workspaceId, senderId: userId, content }], {
      session,
    });
    return created;
  });
  await message.populate('senderId', 'username');
  return messageView(message);
}

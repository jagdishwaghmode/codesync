import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WorkspaceMember } from '../src/models/workspace-member.model.js';
import { Invitation } from '../src/models/invitation.model.js';
import { Message } from '../src/models/message.model.js';

let database;
const objectId = () => new mongoose.Types.ObjectId();

beforeAll(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  await Promise.all([WorkspaceMember.init(), Invitation.init(), Message.init()]);
}, 60000);

beforeEach(async () => {
  await WorkspaceMember.deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
  await database?.stop();
});

describe('database index enforcement (real temporary MongoDB)', () => {
  it('rejects a second owner in the same workspace', async () => {
    const workspaceId = objectId();
    await WorkspaceMember.create({ workspaceId, userId: objectId(), role: 'owner' });
    await expect(
      WorkspaceMember.create({ workspaceId, userId: objectId(), role: 'owner' }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('allows multiple editors and viewers alongside the owner', async () => {
    const workspaceId = objectId();
    for (const role of ['owner', 'editor', 'editor', 'viewer', 'viewer']) {
      await WorkspaceMember.create({ workspaceId, userId: objectId(), role });
    }
    expect(await WorkspaceMember.countDocuments({ workspaceId })).toBe(5);
  });

  it('allows independent owners in different workspaces', async () => {
    const userId = objectId();
    await WorkspaceMember.create({ workspaceId: objectId(), userId, role: 'owner' });
    await WorkspaceMember.create({ workspaceId: objectId(), userId, role: 'owner' });
    expect(await WorkspaceMember.countDocuments({ userId })).toBe(2);
  });

  it('still rejects duplicate membership even with a different role', async () => {
    const membership = { workspaceId: objectId(), userId: objectId() };
    await WorkspaceMember.create({ ...membership, role: 'editor' });
    await expect(WorkspaceMember.create({ ...membership, role: 'viewer' })).rejects.toMatchObject({
      code: 11000,
    });
  });

  it('rejects promoting another member while an owner exists', async () => {
    const workspaceId = objectId();
    await WorkspaceMember.create({ workspaceId, userId: objectId(), role: 'owner' });
    const editor = await WorkspaceMember.create({
      workspaceId,
      userId: objectId(),
      role: 'editor',
    });
    await expect(
      WorkspaceMember.updateOne({ _id: editor._id }, { $set: { role: 'owner' } }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('creates lookup indexes and retains invitation TTL without a redundant message index', async () => {
    const members = await WorkspaceMember.collection.indexes();
    expect(members.some(({ key }) => key.userId === 1 && Object.keys(key)[0] === 'userId')).toBe(
      true,
    );
    const invitations = await Invitation.collection.indexes();
    expect(
      invitations.some(
        ({ key }) => key.workspaceId === 1 && key.revokedAt === 1 && key.expiresAt === 1,
      ),
    ).toBe(true);
    expect(
      invitations.some(
        ({ key, expireAfterSeconds }) => key.expiresAt === 1 && expireAfterSeconds === 0,
      ),
    ).toBe(true);
    const messages = await Message.collection.indexes();
    expect(messages.some(({ key }) => key.workspaceId === 1 && key.createdAt === -1)).toBe(true);
    expect(messages.some(({ key }) => key.workspaceId === 1 && Object.keys(key).length === 1)).toBe(
      false,
    );
  });
});

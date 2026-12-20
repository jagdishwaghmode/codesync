import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { io as connectSocket } from 'socket.io-client';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
import { connectDatabase } from '../src/config/database.js';
import { attachSockets } from '../src/sockets/index.js';
import { User } from '../src/models/user.model.js';
import { Workspace } from '../src/models/workspace.model.js';
import { WorkspaceMember } from '../src/models/workspace-member.model.js';
import { Invitation } from '../src/models/invitation.model.js';
import { Session } from '../src/models/session.model.js';
import { File } from '../src/models/file.model.js';
import { Message } from '../src/models/message.model.js';
import { Execution } from '../src/models/execution.model.js';
import { authorizeWorkspace } from '../src/services/workspace.service.js';
import * as Y from 'yjs';

const origin = 'http://localhost:5173';
const password = 'correct horse battery';
let config, app, replica, server, io, socketUrl;
const accounts = {};
const sockets = [];
let sequence = 0;
const api = (method, path, cookie) => {
  const call = request(app)[method](path).set('Origin', origin);
  if (cookie) call.set('Cookie', cookie);
  return call;
};
const register = (email = `person${++sequence}@example.com`) =>
  api('post', '/api/auth/register').send({ username: 'Developer', email, password });
async function workspace(cookie = accounts.owner.cookie) {
  const result = await api('post', '/api/workspaces', cookie).send({
    name: `Workspace ${++sequence}`,
  });
  expect(result.status).toBe(201);
  return result.body.data.id;
}
async function invite(id, role = 'editor') {
  const result = await api('post', `/api/workspaces/${id}/invitations`, accounts.owner.cookie).send(
    { role },
  );
  expect(result.status).toBe(201);
  return { ...result.body.data, token: result.body.data.url.split('/').at(-1) };
}
const accept = (token, cookie) => api('post', `/api/invitations/${token}/accept`, cookie).send({});
function socket(cookie, socketOrigin = origin) {
  const client = connectSocket(socketUrl, {
    transports: ['websocket'],
    reconnection: false,
    autoConnect: false,
    extraHeaders: { Origin: socketOrigin, ...(cookie ? { Cookie: cookie } : {}) },
  });
  sockets.push(client);
  return client;
}
const connected = (client) =>
  new Promise((resolve, reject) => {
    client.once('connect', resolve);
    client.once('connect_error', reject);
    client.connect();
  });
const event = (client, name, payload) =>
  new Promise((resolve, reject) =>
    client
      .timeout(3000)
      .emit(name, payload, (error, response) => (error ? reject(error) : resolve(response))),
  );

beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  config = {
    ...readConfig({
      NODE_ENV: 'test',
      MONGODB_URI: replica.getUri(),
      JWT_SECRET: 'test-only-secret-at-least-thirty-two-characters',
      CLIENT_ORIGIN: origin,
    }),
    bcryptRounds: 4,
    authLimit: 100,
    invitationLimit: 100,
  };
  await connectDatabase(config.mongoUri);
  app = createApp(config);
  server = createServer(app);
  io = attachSockets(server, app, config);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  socketUrl = `http://127.0.0.1:${server.address().port}`;
  for (const role of ['owner', 'editor', 'viewer', 'outsider']) {
    const result = await register(`${role}@example.com`);
    expect(result.status).toBe(201);
    accounts[role] = {
      user: result.body.data,
      cookie: result.headers['set-cookie'][0].split(';')[0],
    };
  }
}, 60000);

afterAll(async () => {
  sockets.forEach((client) => client.disconnect());
  await new Promise((resolve) => (io ? io.close(resolve) : resolve()));
  await mongoose.disconnect();
  await replica?.stop();
});

describe('authentication and request security', () => {
  it('registers with a bcrypt hash and an httpOnly cookie without exposing secrets', async () => {
    const result = await register();
    expect(result.status).toBe(201);
    expect(result.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(result.headers['set-cookie'][0]).toContain('SameSite=Lax');
    expect(result.body.data).not.toHaveProperty('passwordHash');
    const user = await User.findById(result.body.data.id).select('+passwordHash');
    expect(await bcrypt.compare(password, user.passwordHash)).toBe(true);
    expect(user.passwordHash).not.toBe(password);
  });
  it('rejects duplicate email regardless of case and surrounding whitespace', async () => {
    expect((await register(' OWNER@EXAMPLE.COM ')).status).toBe(409);
  });
  it.each([
    { username: 'x', email: 'bad', password: 'short' },
    { username: 'Valid', email: 'valid@example.com', password: '😀'.repeat(19) },
    { username: 'Valid', email: { $ne: null }, password },
    { username: 'Valid', email: 'valid@example.com', password, role: 'owner' },
  ])('rejects invalid registration data %#', async (body) => {
    expect((await api('post', '/api/auth/register').send(body)).status).toBe(400);
  });
  it('logs in and returns the current user', async () => {
    const login = await api('post', '/api/auth/login').send({
      email: 'owner@example.com',
      password,
    });
    expect(login.status).toBe(200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    expect((await api('get', '/api/auth/me', cookie)).body.data.id).toBe(accounts.owner.user.id);
  });
  it('atomically rotates the session slot for sequential sign-ins and invalidates the old token', async () => {
    const first = await register();
    const firstCookie = first.headers['set-cookie'][0].split(';')[0];
    const firstClaims = jwt.decode(firstCookie.split('=')[1]);
    const second = await api('post', '/api/auth/login', firstCookie).send({
      email: first.body.data.email,
      password,
    });
    const secondCookie = second.headers['set-cookie'][0].split(';')[0];
    const secondClaims = jwt.decode(secondCookie.split('=')[1]);
    expect(secondClaims.jti).toBe(firstClaims.jti);
    expect(secondClaims.version).not.toBe(firstClaims.version);
    expect((await api('get', '/api/auth/me', firstCookie)).status).toBe(401);
    expect((await api('get', '/api/auth/me', secondCookie)).status).toBe(200);
    expect(await Session.countDocuments({ _id: firstClaims.jti })).toBe(1);
  });
  it('makes concurrent sign-ins on one cookie race to exactly one valid token', async () => {
    const first = await register();
    const cookie = first.headers['set-cookie'][0].split(';')[0];
    const login = () =>
      api('post', '/api/auth/login', cookie).send({ email: first.body.data.email, password });
    const results = await Promise.all([login(), login()]);
    expect(results.map(({ status }) => status)).toEqual([200, 200]);
    const cookies = results.map(({ headers }) => headers['set-cookie'][0].split(';')[0]);
    const responses = await Promise.all(cookies.map((value) => api('get', '/api/auth/me', value)));
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 401]);
  });
  it('does not let an old logout remove a concurrently rotated session', async () => {
    const first = await register();
    const oldCookie = first.headers['set-cookie'][0].split(';')[0];
    const result = await api('post', '/api/auth/login', oldCookie).send({
      email: first.body.data.email,
      password,
    });
    const newCookie = result.headers['set-cookie'][0].split(';')[0];
    await api('post', '/api/auth/logout', oldCookie).send({});
    expect((await api('get', '/api/auth/me', newCookie)).status).toBe(200);
  });
  it('returns the same error for a missing account and wrong password', async () => {
    const wrong = await api('post', '/api/auth/login').send({
      email: 'owner@example.com',
      password: 'wrong',
    });
    const unknown = await api('post', '/api/auth/login').send({
      email: 'unknown@example.com',
      password: 'wrong',
    });
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });
  it('protects authenticated routes and rejects tampered JWTs', async () => {
    expect((await api('get', '/api/workspaces')).status).toBe(401);
    expect((await api('get', '/api/auth/me', 'codesync=invalid')).status).toBe(401);
  });
  it('rejects an expired JWT even when the database session is valid', async () => {
    const claims = jwt.decode(accounts.owner.cookie.split('=')[1]);
    const expired = jwt.sign({}, config.jwtSecret, {
      subject: claims.sub,
      jwtid: claims.jti,
      issuer: 'codesync',
      audience: 'codesync-web',
      expiresIn: -1,
    });
    expect((await api('get', '/api/auth/me', `codesync=${expired}`)).status).toBe(401);
  });
  it('invalidates a copied cookie after logout', async () => {
    const result = await register();
    const cookie = result.headers['set-cookie'][0].split(';')[0];
    expect((await api('post', '/api/auth/logout', cookie).send({})).status).toBe(204);
    expect((await api('get', '/api/auth/me', cookie)).status).toBe(401);
  });
  it('requires the exact configured origin on mutations', async () => {
    expect((await request(app).post('/api/auth/login').send({})).status).toBe(403);
    expect(
      (await request(app).post('/api/auth/login').set('Origin', 'https://evil.example').send({}))
        .status,
    ).toBe(403);
    expect(
      (await request(app).post('/api/auth/login').set('Origin', `${origin}.evil.example`).send({}))
        .status,
    ).toBe(403);
  });
  it('returns structured JSON errors for malformed and oversized bodies', async () => {
    const malformed = await api('post', '/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('INVALID_JSON');
    const large = await api('post', '/api/auth/login').send({ text: 'x'.repeat(110000) });
    expect(large.status).toBe(413);
    expect(large.body).not.toHaveProperty('stack');
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .set('Origin', origin)
          .set('Content-Type', 'text/plain')
          .send('x')
      ).status,
    ).toBe(415);
    expect(
      (
        await request(app)
          .get('/api/not-a-route')
          .set('Origin', origin)
          .set('Cookie', accounts.owner.cookie)
      ).status,
    ).toBe(404);
  });
  it('enforces an authentication rate limit', async () => {
    const limited = createApp({ ...config, authLimit: 1 });
    await request(limited).post('/api/auth/login').set('Origin', origin).send({});
    const result = await request(limited).post('/api/auth/login').set('Origin', origin).send({});
    expect(result.status).toBe(429);
    expect(result.body.error.code).toBe('RATE_LIMITED');
  });
  it('uses secure host-only cookies in production and rejects weak configuration', async () => {
    const productionConfig = readConfig({
      NODE_ENV: 'production',
      MONGODB_URI: config.mongoUri,
      JWT_SECRET: config.jwtSecret,
      CLIENT_ORIGIN: 'https://codesync.example',
    });
    const production = createApp({ ...productionConfig, bcryptRounds: 4 });
    const result = await request(production)
      .post('/api/auth/login')
      .set('Origin', productionConfig.clientOrigin)
      .send({ email: 'owner@example.com', password });
    expect(result.status).toBe(200);
    expect(result.headers['set-cookie'][0]).toContain('__Host-codesync=');
    expect(result.headers['set-cookie'][0]).toContain('Secure');
    expect(result.headers['set-cookie'][0]).not.toContain('Domain=');
    expect(() => readConfig({ JWT_SECRET: 'short' })).toThrow();
  });
  it('enforces invitation request rate limits', async () => {
    const limited = createApp({ ...config, invitationLimit: 1 });
    const path = `/api/invitations/${'a'.repeat(64)}/accept`;
    await request(limited)
      .post(path)
      .set('Origin', origin)
      .set('Cookie', accounts.editor.cookie)
      .send({});
    const result = await request(limited)
      .post(path)
      .set('Origin', origin)
      .set('Cookie', accounts.editor.cookie)
      .send({});
    expect(result.status).toBe(429);
  });
});

describe('workspace membership and invitations', () => {
  it('creates workspace and exactly one matching owner membership', async () => {
    const id = await workspace();
    const members = await WorkspaceMember.find({ workspaceId: id }).lean();
    expect(members).toHaveLength(1);
    expect(String(members[0].userId)).toBe(accounts.owner.user.id);
    expect(members[0].role).toBe('owner');
  });
  it('does not expose a private workspace to an outsider', async () => {
    const id = await workspace();
    for (const suffix of ['', '/members', '/invitations'])
      expect(
        (await api('get', `/api/workspaces/${id}${suffix}`, accounts.outsider.cookie)).status,
      ).toBe(404);
    expect(
      (
        await api('patch', `/api/workspaces/${id}`, accounts.outsider.cookie).send({
          name: 'stolen',
        })
      ).status,
    ).toBe(404);
  });
  it('lets an owner rename and validates IDs, queries, and body fields', async () => {
    const id = await workspace();
    expect(
      (await api('patch', `/api/workspaces/${id}`, accounts.owner.cookie).send({ name: 'Renamed' }))
        .body.data.name,
    ).toBe('Renamed');
    expect((await api('get', '/api/workspaces/nope', accounts.owner.cookie)).status).toBe(400);
    expect((await api('get', '/api/workspaces?page=-1', accounts.owner.cookie)).status).toBe(400);
    expect(
      (
        await api('patch', `/api/workspaces/${id}`, accounts.owner.cookie).send({
          owner: accounts.outsider.user.id,
        })
      ).status,
    ).toBe(400);
  });
  it('keeps reusable invitation tokens hashed and accepts two different members', async () => {
    const id = await workspace();
    const invitation = await invite(id);
    const stored = await Invitation.findById(invitation.id).select('+tokenHash');
    expect(stored.tokenHash).toBe(createHash('sha256').update(invitation.token).digest('hex'));
    expect(stored.toJSON()).not.toHaveProperty('token');
    expect((await accept(invitation.token, accounts.editor.cookie)).body.data.role).toBe('editor');
    expect((await accept(invitation.token, accounts.viewer.cookie)).body.data.role).toBe('editor');
  });
  it('preserves omitted fields when renaming and rejects an empty patch', async () => {
    const created = await api('post', '/api/workspaces', accounts.owner.cookie).send({
      name: 'Original',
      description: 'Keep this',
      defaultLanguage: 'python',
    });
    const path = `/api/workspaces/${created.body.data.id}`;
    const result = await api('patch', path, accounts.owner.cookie).send({ name: 'Renamed' });
    expect(result.body.data.description).toBe('Keep this');
    expect(result.body.data.defaultLanguage).toBe('python');
    expect((await api('patch', path, accounts.owner.cookie).send({})).status).toBe(400);
  });
  it('does not upgrade a viewer or demote an owner through another invitation', async () => {
    const id = await workspace();
    const viewLink = await invite(id, 'viewer');
    await accept(viewLink.token, accounts.viewer.cookie);
    const editLink = await invite(id, 'editor');
    expect((await accept(editLink.token, accounts.viewer.cookie)).body.data.role).toBe('viewer');
    expect((await accept(viewLink.token, accounts.owner.cookie)).body.data.role).toBe('owner');
  });
  it('serializes concurrent acceptance to a single membership', async () => {
    const id = await workspace();
    const link = await invite(id);
    const results = await Promise.all([
      accept(link.token, accounts.editor.cookie),
      accept(link.token, accounts.editor.cookie),
    ]);
    expect(results.map((result) => result.status)).toEqual([200, 200]);
    expect(
      await WorkspaceMember.countDocuments({ workspaceId: id, userId: accounts.editor.user.id }),
    ).toBe(1);
  });
  it('enforces expiry immediately and revocation independently of TTL cleanup', async () => {
    const id = await workspace();
    const expired = await invite(id);
    await Invitation.updateOne(
      { _id: expired.id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    expect((await accept(expired.token, accounts.editor.cookie)).status).toBe(404);
    const revoked = await invite(id);
    expect(
      (
        await api(
          'delete',
          `/api/workspaces/${id}/invitations/${revoked.id}`,
          accounts.owner.cookie,
        )
      ).status,
    ).toBe(204);
    expect((await accept(revoked.token, accounts.editor.cookie)).status).toBe(404);
  });
  it('prevents cross-workspace invitation revocation', async () => {
    const id = await workspace();
    const other = await workspace();
    const link = await invite(id);
    expect(
      (
        await api(
          'delete',
          `/api/workspaces/${other}/invitations/${link.id}`,
          accounts.owner.cookie,
        )
      ).status,
    ).toBe(404);
    expect((await accept(link.token, accounts.editor.cookie)).status).toBe(200);
  });
  it.each(['editor', 'viewer'])('enforces %s workspace-management restrictions', async (role) => {
    const id = await workspace();
    const link = await invite(id, role);
    await accept(link.token, accounts[role].cookie);
    const cookie = accounts[role].cookie;
    expect((await api('get', `/api/workspaces/${id}`, cookie)).status).toBe(200);
    expect((await api('get', `/api/workspaces/${id}/members`, cookie)).body.data).toHaveLength(2);
    expect((await api('patch', `/api/workspaces/${id}`, cookie).send({ name: 'No' })).status).toBe(
      403,
    );
    expect((await api('delete', `/api/workspaces/${id}`, cookie)).status).toBe(403);
    expect(
      (await api('post', `/api/workspaces/${id}/invitations`, cookie).send({ role: 'owner' }))
        .status,
    ).toBe(400);
    expect(
      (await api('post', `/api/workspaces/${id}/invitations`, cookie).send({ role: 'editor' }))
        .status,
    ).toBe(403);
    if (role === 'viewer')
      await expect(
        authorizeWorkspace(id, accounts[role].user.id, ['owner', 'editor']),
      ).rejects.toMatchObject({ status: 403 });
    else
      expect(
        (await authorizeWorkspace(id, accounts[role].user.id, ['owner', 'editor'])).membership.role,
      ).toBe('editor');
  });
  it('lists owned/joined workspaces with accurate counts and literal search', async () => {
    const id = await workspace(accounts.outsider.cookie);
    await api('patch', `/api/workspaces/${id}`, accounts.outsider.cookie).send({
      name: 'Literal [brackets]',
    });
    const result = await api(
      'get',
      '/api/workspaces?q=%5Bbrackets%5D&scope=owned',
      accounts.outsider.cookie,
    );
    expect(result.status).toBe(200);
    expect(result.body.data.items.map((item) => item.id)).toEqual([id]);
    expect(result.body.data.stats.owned).toBe(1);
    const joined = await api('get', '/api/workspaces?scope=joined', accounts.editor.cookie);
    expect(joined.body.data.items.length).toBeGreaterThan(0);
    expect(joined.body.data.items.every((item) => item.role === 'editor')).toBe(true);
  });
  it('allows members to leave, prevents owner departure, and removes access', async () => {
    const id = await workspace();
    const link = await invite(id);
    await accept(link.token, accounts.editor.cookie);
    expect(
      (await api('post', `/api/workspaces/${id}/leave`, accounts.owner.cookie).send({})).status,
    ).toBe(409);
    expect(
      (await api('post', `/api/workspaces/${id}/leave`, accounts.editor.cookie).send({})).status,
    ).toBe(204);
    expect((await api('get', `/api/workspaces/${id}`, accounts.editor.cookie)).status).toBe(404);
  });
  it('deletes all related data without deleting another workspace', async () => {
    const id = await workspace();
    const other = await workspace();
    const link = await invite(id);
    const file = await File.create({
      workspaceId: id,
      name: 'main.js',
      type: 'file',
      createdBy: accounts.owner.user.id,
    });
    await Message.create({ workspaceId: id, senderId: accounts.owner.user.id, content: 'test' });
    await Execution.create({
      workspaceId: id,
      fileId: file._id,
      userId: accounts.owner.user.id,
      language: 'javascript',
      status: 'completed',
    });
    expect((await api('delete', `/api/workspaces/${id}`, accounts.owner.cookie)).status).toBe(204);
    for (const model of [WorkspaceMember, File, Invitation, Message, Execution])
      expect(await model.countDocuments({ workspaceId: id })).toBe(0);
    expect(await Workspace.findById(id)).toBeNull();
    expect(await Workspace.findById(other)).not.toBeNull();
    expect((await accept(link.token, accounts.editor.cookie)).status).toBe(404);
  });
  it('does not leave orphan memberships during concurrent deletion and acceptance', async () => {
    const id = await workspace();
    const link = await invite(id);
    const [deleted, accepted] = await Promise.all([
      api('delete', `/api/workspaces/${id}`, accounts.owner.cookie),
      accept(link.token, accounts.editor.cookie),
    ]);
    expect(deleted.status).toBe(204);
    expect([200, 404]).toContain(accepted.status);
    expect(await WorkspaceMember.countDocuments({ workspaceId: id })).toBe(0);
  });
});

describe('authenticated Socket.IO collaboration boundary', () => {
  it('rejects connections without a valid session or allowed origin', async () => {
    await expect(connected(socket())).rejects.toThrow();
    await expect(
      connected(socket(accounts.owner.cookie, 'https://evil.example')),
    ).rejects.toThrow();
  });
  it('authorizes room entry and rejects spoofed roles and malformed document events', async () => {
    const id = await workspace();
    const client = socket(accounts.owner.cookie);
    await connected(client);
    expect((await event(client, 'workspace:join', { workspaceId: id })).data.role).toBe('owner');
    expect(
      (await event(client, 'workspace:join', { workspaceId: id, role: 'owner' })).error.code,
    ).toBe('INVALID_EVENT');
    expect((await event(client, 'document:update', { workspaceId: id })).error.code).toBe(
      'INVALID_EVENT',
    );
    const outsider = socket(accounts.outsider.cookie);
    await connected(outsider);
    expect((await event(outsider, 'workspace:join', { workspaceId: id })).success).toBe(false);
  });
  it('disconnects the socket after logout and rejects replay of its session', async () => {
    const registered = await register();
    const cookie = registered.headers['set-cookie'][0].split(';')[0];
    const client = socket(cookie);
    await connected(client);
    const disconnected = new Promise((resolve) => client.once('disconnect', resolve));
    await api('post', '/api/auth/logout', cookie).send({});
    await disconnected;
    expect(client.connected).toBe(false);
    await expect(connected(socket(cookie))).rejects.toThrow();
  });
  it('revalidates the session on every event', async () => {
    const registered = await register();
    const cookie = registered.headers['set-cookie'][0].split(';')[0];
    const client = socket(cookie);
    await connected(client);
    const claims = jwt.decode(cookie.split('=')[1]);
    await Session.deleteOne({ _id: claims.jti });
    const response = await event(client, 'workspace:join', {
      workspaceId: new mongoose.Types.ObjectId().toString(),
    });
    expect(response.error.code).toBe('UNAUTHENTICATED');
  });
  it('disconnects all user tabs on workspace departure and rejects rejoining the room', async () => {
    const id = await workspace();
    const link = await invite(id, 'viewer');
    await accept(link.token, accounts.viewer.cookie);
    const client = socket(accounts.viewer.cookie);
    await connected(client);
    expect((await event(client, 'workspace:join', { workspaceId: id })).data.role).toBe('viewer');
    const disconnected = new Promise((resolve) => client.once('disconnect', resolve));
    expect(
      (await api('post', `/api/workspaces/${id}/leave`, accounts.viewer.cookie).send({})).status,
    ).toBe(204);
    await disconnected;
    const reconnect = socket(accounts.viewer.cookie);
    await connected(reconnect);
    expect((await event(reconnect, 'workspace:join', { workspaceId: id })).success).toBe(false);
  });
  it('rate limits socket events', async () => {
    const client = socket(accounts.owner.cookie);
    await connected(client);
    for (let index = 0; index < 60; index++) await event(client, 'unsupported', {});
    expect((await event(client, 'unsupported', {})).error.code).toBe('RATE_LIMITED');
  });
});

describe('Phase 3 files and Yjs collaboration', () => {
  it('creates nested files, enforces editor roles, and deletes folder descendants', async () => {
    const id = await workspace();
    const folder = await api('post', `/api/workspaces/${id}/files`, accounts.owner.cookie).send({
      name: 'src',
      type: 'folder',
    });
    expect(folder.status).toBe(201);
    const file = await api('post', `/api/workspaces/${id}/files`, accounts.owner.cookie).send({
      name: 'main.js',
      type: 'file',
      parentId: folder.body.data.id,
    });
    expect(file.status).toBe(201);
    const link = await invite(id, 'viewer');
    await accept(link.token, accounts.viewer.cookie);
    expect(
      (
        await api('post', `/api/workspaces/${id}/files`, accounts.viewer.cookie).send({
          name: 'bad.js',
          type: 'file',
        })
      ).status,
    ).toBe(403);
    expect(
      (await api('delete', `/api/files/${folder.body.data.id}`, accounts.owner.cookie)).body.data,
    ).toMatchObject({ workspaceId: id, count: 2 });
    expect(
      (await api('get', `/api/workspaces/${id}/files`, accounts.owner.cookie)).body.data,
    ).toHaveLength(0);
  });

  it('blocks viewer and cross-workspace file mutations', async () => {
    const id = await workspace();
    const created = await api('post', `/api/workspaces/${id}/files`, accounts.owner.cookie).send({
      name: 'protected.js',
      type: 'file',
    });
    const fileId = created.body.data.id;
    const viewerLink = await invite(id, 'viewer');
    await accept(viewerLink.token, accounts.viewer.cookie);

    expect(
      (
        await api('patch', `/api/files/${fileId}`, accounts.viewer.cookie).send({
          name: 'changed.js',
        })
      ).status,
    ).toBe(403);
    expect((await api('delete', `/api/files/${fileId}`, accounts.viewer.cookie)).status).toBe(403);

    const other = await workspace(accounts.outsider.cookie);
    expect(
      (
        await api('patch', `/api/files/${fileId}`, accounts.outsider.cookie).send({
          name: 'stolen.js',
        })
      ).status,
    ).toBe(404);
    expect(await Workspace.findById(other)).not.toBeNull();
  });

  it('broadcasts file creation and rename updates to workspace members', async () => {
    const id = await workspace();
    const link = await invite(id, 'editor');
    await accept(link.token, accounts.editor.cookie);
    const owner = socket(accounts.owner.cookie);
    const editor = socket(accounts.editor.cookie);
    await Promise.all([connected(owner), connected(editor)]);
    await Promise.all([
      event(owner, 'workspace:join', { workspaceId: id }),
      event(editor, 'workspace:join', { workspaceId: id }),
    ]);

    const createdEvent = new Promise((resolve) => editor.once('file:changed', resolve));
    const created = await api('post', `/api/workspaces/${id}/files`, accounts.owner.cookie).send({
      name: 'live.js',
      type: 'file',
    });
    expect(created.status).toBe(201);
    await expect(createdEvent).resolves.toMatchObject({
      id: created.body.data.id,
      name: 'live.js',
    });

    const renamedEvent = new Promise((resolve) => editor.once('file:changed', resolve));
    const renamed = await api(
      'patch',
      `/api/files/${created.body.data.id}`,
      accounts.owner.cookie,
    ).send({
      name: 'renamed.py',
    });
    expect(renamed.status).toBe(200);
    await expect(renamedEvent).resolves.toMatchObject({
      id: created.body.data.id,
      name: 'renamed.py',
      language: 'python',
    });
    owner.disconnect();
    editor.disconnect();
  });

  it('synchronizes edits between authorized clients and persists the Yjs snapshot', async () => {
    const id = await workspace();
    const created = await api('post', `/api/workspaces/${id}/files`, accounts.owner.cookie).send({
      name: 'shared.js',
      type: 'file',
    });
    const fileId = created.body.data.id;
    const link = await invite(id, 'editor');
    await accept(link.token, accounts.editor.cookie);
    const owner = socket(accounts.owner.cookie);
    const editor = socket(accounts.editor.cookie);
    await Promise.all([connected(owner), connected(editor)]);
    const ownerDoc = new Y.Doc();
    const editorDoc = new Y.Doc();
    const ownerState = await event(owner, 'document:join', {
      fileId,
      stateVector: Y.encodeStateVector(ownerDoc),
    });
    const editorState = await event(editor, 'document:join', {
      fileId,
      stateVector: Y.encodeStateVector(editorDoc),
    });
    Y.applyUpdate(ownerDoc, new Uint8Array(ownerState.data.state));
    Y.applyUpdate(editorDoc, new Uint8Array(editorState.data.state));
    const remoteUpdate = new Promise((resolve) => editor.once('document:update', resolve));
    ownerDoc.getText('content').insert(0, 'shared change');
    await event(owner, 'document:update', { fileId, update: Y.encodeStateAsUpdate(ownerDoc) });
    const delivered = await remoteUpdate;
    Y.applyUpdate(editorDoc, new Uint8Array(delivered.update));
    expect(editorDoc.getText('content').toString()).toBe('shared change');
    await new Promise((resolve) => setTimeout(resolve, 700));
    const saved = await File.findById(fileId).select('+documentState');
    const restored = new Y.Doc();
    Y.applyUpdate(restored, new Uint8Array(saved.documentState));
    expect(restored.getText('content').toString()).toBe('shared change');
    const viewerLink = await invite(id, 'viewer');
    await accept(viewerLink.token, accounts.viewer.cookie);
    const viewer = socket(accounts.viewer.cookie);
    await connected(viewer);
    await event(viewer, 'document:join', { fileId });
    expect(
      (await event(viewer, 'document:update', { fileId, update: Y.encodeStateAsUpdate(restored) }))
        .error.code,
    ).toBe('FORBIDDEN');
    ownerDoc.destroy();
    editorDoc.destroy();
    restored.destroy();
  });

  it('merges simultaneous Yjs edits from two authorized clients', async () => {
    const id = await workspace();
    const created = await api('post', `/api/workspaces/${id}/files`, accounts.owner.cookie).send({
      name: 'concurrent.js',
      type: 'file',
    });
    const fileId = created.body.data.id;
    const link = await invite(id, 'editor');
    await accept(link.token, accounts.editor.cookie);
    const owner = socket(accounts.owner.cookie);
    const editor = socket(accounts.editor.cookie);
    await Promise.all([connected(owner), connected(editor)]);

    const ownerDoc = new Y.Doc();
    const editorDoc = new Y.Doc();
    await Promise.all([
      event(owner, 'document:join', { fileId, stateVector: Y.encodeStateVector(ownerDoc) }),
      event(editor, 'document:join', { fileId, stateVector: Y.encodeStateVector(editorDoc) }),
    ]);

    ownerDoc.getText('content').insert(0, 'owner');
    editorDoc.getText('content').insert(0, 'editor');
    await Promise.all([
      event(owner, 'document:update', { fileId, update: Y.encodeStateAsUpdate(ownerDoc) }),
      event(editor, 'document:update', { fileId, update: Y.encodeStateAsUpdate(editorDoc) }),
    ]);

    const observer = socket(accounts.owner.cookie);
    await connected(observer);
    const synced = await event(observer, 'document:join', { fileId });
    const restored = new Y.Doc();
    Y.applyUpdate(restored, new Uint8Array(synced.data.state));
    expect(restored.getText('content').toString()).toContain('owner');
    expect(restored.getText('content').toString()).toContain('editor');

    ownerDoc.destroy();
    editorDoc.destroy();
    restored.destroy();
  });

  it('rejoins a Yjs document after reconnect and synchronizes updates missed offline', async () => {
    const id = await workspace();
    const created = await api('post', `/api/workspaces/${id}/files`, accounts.owner.cookie).send({
      name: 'reconnect.js',
      type: 'file',
    });
    const fileId = created.body.data.id;
    const link = await invite(id, 'editor');
    await accept(link.token, accounts.editor.cookie);
    const owner = socket(accounts.owner.cookie);
    const editor = socket(accounts.editor.cookie);
    await Promise.all([connected(owner), connected(editor)]);

    const ownerDoc = new Y.Doc();
    const editorDoc = new Y.Doc();
    await event(owner, 'document:join', { fileId, stateVector: Y.encodeStateVector(ownerDoc) });
    await event(editor, 'document:join', { fileId, stateVector: Y.encodeStateVector(editorDoc) });
    editor.disconnect();

    ownerDoc.getText('content').insert(0, 'server update');
    await event(owner, 'document:update', { fileId, update: Y.encodeStateAsUpdate(ownerDoc) });

    await connected(editor);
    const synced = await event(editor, 'document:join', {
      fileId,
      stateVector: Y.encodeStateVector(editorDoc),
    });
    Y.applyUpdate(editorDoc, new Uint8Array(synced.data.state));
    expect(editorDoc.getText('content').toString()).toBe('server update');

    ownerDoc.destroy();
    editorDoc.destroy();
  });

  it('disconnects active document clients on workspace deletion', async () => {
    const id = await workspace();
    const created = await api('post', `/api/workspaces/${id}/files`, accounts.owner.cookie).send({
      name: 'presence.js',
      type: 'file',
    });
    const fileId = created.body.data.id;
    const owner = socket(accounts.owner.cookie);
    await connected(owner);
    await event(owner, 'document:join', { fileId });
    const disconnected = new Promise((resolve) => owner.once('disconnect', resolve));
    expect((await api('delete', `/api/workspaces/${id}`, accounts.owner.cookie)).status).toBe(204);
    await disconnected;
  }, 15000);
});

describe('Phase 4 chat and execution boundary', () => {
  it('limits call signaling to members and peers in the same workspace call', async () => {
    const id = await workspace();
    const link = await invite(id, 'editor');
    await accept(link.token, accounts.editor.cookie);
    const owner = socket(accounts.owner.cookie);
    const editor = socket(accounts.editor.cookie);
    const outsider = socket(accounts.outsider.cookie);
    await Promise.all([connected(owner), connected(editor), connected(outsider)]);
    expect((await event(outsider, 'call:join', { workspaceId: id })).error.code).toBe(
      'WORKSPACE_NOT_FOUND',
    );
    expect((await event(owner, 'call:join', { workspaceId: id })).data).toEqual([]);
    expect((await event(editor, 'call:join', { workspaceId: id })).data).toMatchObject([
      { id: owner.id },
    ]);
    const received = new Promise((resolve) => owner.once('call:signal', resolve));
    expect(
      (
        await event(editor, 'call:signal', {
          workspaceId: id,
          to: owner.id,
          type: 'offer',
          data: '{}',
        })
      ).success,
    ).toBe(true);
    await expect(received).resolves.toMatchObject({ from: editor.id, type: 'offer', data: '{}' });
    expect(
      (
        await event(editor, 'call:signal', {
          workspaceId: id,
          to: outsider.id,
          type: 'offer',
          data: '{}',
        })
      ).error.code,
    ).toBe('FORBIDDEN');
    expect(
      (
        await event(editor, 'call:signal', {
          workspaceId: id,
          to: owner.id,
          type: 'offer',
          data: 'x'.repeat(16001),
        })
      ).error.code,
    ).toBe('INVALID_EVENT');
    expect((await event(editor, 'call:leave', { workspaceId: id })).success).toBe(true);
    expect(
      (
        await event(editor, 'call:signal', {
          workspaceId: id,
          to: owner.id,
          type: 'ice',
          data: '{}',
        })
      ).error.code,
    ).toBe('FORBIDDEN');
  });
  it('stores chat history and broadcasts member messages to the workspace room', async () => {
    const id = await workspace();
    const link = await invite(id, 'editor');
    await accept(link.token, accounts.editor.cookie);
    const owner = socket(accounts.owner.cookie);
    const editor = socket(accounts.editor.cookie);
    await Promise.all([connected(owner), connected(editor)]);
    await Promise.all([
      event(owner, 'workspace:join', { workspaceId: id }),
      event(editor, 'workspace:join', { workspaceId: id }),
    ]);
    const received = new Promise((resolve) => owner.once('chat:message', resolve));
    const sent = await event(editor, 'chat:send', { workspaceId: id, content: 'Hello team' });
    expect(sent.data.content).toBe('Hello team');
    expect((await received).sender.username).toBe('Developer');
    const history = await api('get', `/api/workspaces/${id}/messages`, accounts.owner.cookie);
    expect(history.body.data.map(({ content }) => content)).toContain('Hello team');
    expect(
      (
        await api('post', `/api/workspaces/${id}/messages`, accounts.outsider.cookie).send({
          content: 'intrusion',
        })
      ).status,
    ).toBe(404);
  });

  it('returns an honest disabled execution record until a provider is configured', async () => {
    const id = await workspace();
    const file = await api('post', `/api/workspaces/${id}/files`, accounts.owner.cookie).send({
      name: 'main.js',
      type: 'file',
    });
    const result = await api(
      'post',
      `/api/workspaces/${id}/executions`,
      accounts.owner.cookie,
    ).send({
      fileId: file.body.data.id,
      source: 'console.log("safe");',
    });
    expect(result.status).toBe(201);
    expect(result.body.data).toMatchObject({
      status: 'disabled',
      stderr: 'No remote execution provider is configured.',
    });
    const link = await invite(id, 'viewer');
    await accept(link.token, accounts.viewer.cookie);
    expect(
      (
        await api('post', `/api/workspaces/${id}/executions`, accounts.viewer.cookie).send({
          fileId: file.body.data.id,
          source: '1 + 1',
        })
      ).status,
    ).toBe(403);
  });
});

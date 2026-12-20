import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { User } from '../models/user.model.js';
import { Session } from '../models/session.model.js';
import { AppError } from '../utils/errors.js';

export const userView = (user) => ({
  id: String(user._id),
  username: user.username,
  email: user.email,
  avatar: user.avatar || '',
  createdAt: user.createdAt,
});
const denied = () => new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
const issuer = 'codesync';
const audience = 'codesync-web';

export function createAuthService(config) {
  // Equal-cost password comparison for unknown emails avoids the fast failure path.
  const dummyHash = bcrypt.hash(randomUUID(), config.bcryptRounds);
  async function startSession(user) {
    const id = randomUUID();
    const expiresAt = new Date(Date.now() + config.sessionSeconds * 1000);
    await Session.create({ _id: id, userId: user._id, expiresAt });
    const token = jwt.sign({}, config.jwtSecret, {
      algorithm: 'HS256',
      subject: String(user._id),
      jwtid: id,
      expiresIn: config.sessionSeconds,
      issuer,
      audience,
    });
    return { user: userView(user), token };
  }
  return {
    async register(input) {
      const passwordHash = await bcrypt.hash(input.password, config.bcryptRounds);
      try {
        const user = await User.create({
          username: input.username,
          email: input.email,
          passwordHash,
        });
        return await startSession(user);
      } catch (error) {
        if (error.code === 11000)
          throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
        throw error;
      }
    },
    async login(input) {
      const user = await User.findOne({ email: input.email }).select('+passwordHash');
      const matches = await bcrypt.compare(input.password, user?.passwordHash || (await dummyHash));
      if (!user || !matches || Buffer.byteLength(input.password, 'utf8') > 72)
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
      return startSession(user);
    },
    async authenticate(token) {
      if (!token) throw denied();
      let claims;
      try {
        claims = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'], issuer, audience });
      } catch {
        throw denied();
      }
      if (
        typeof claims.sub !== 'string' ||
        !/^[a-f\d]{24}$/i.test(claims.sub) ||
        typeof claims.jti !== 'string'
      )
        throw denied();
      const session = await Session.findOne({
        _id: claims.jti,
        userId: claims.sub,
        expiresAt: { $gt: new Date() },
      }).lean();
      if (!session) throw denied();
      const user = await User.findById(claims.sub);
      if (!user) throw denied();
      return { user: userView(user), sessionId: session._id, expiresAt: session.expiresAt };
    },
    async logout(sessionId) {
      await Session.deleteOne({ _id: sessionId });
    },
  };
}

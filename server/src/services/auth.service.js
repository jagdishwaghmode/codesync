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

function verifiedClaims(token, config) {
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
    typeof claims.jti !== 'string' ||
    (claims.version !== undefined && typeof claims.version !== 'string')
  )
    throw denied();
  return claims;
}

export function createAuthService(config) {
  // Equal-cost password comparison for unknown emails avoids the fast failure path.
  const dummyHash = bcrypt.hash(randomUUID(), config.bcryptRounds);
  async function startSession(user, previousToken) {
    let previousId;
    try {
      previousId = verifiedClaims(previousToken, config).jti;
    } catch (error) {
      if (error.status !== 401) throw error;
    }
    const id = previousId || randomUUID();
    const version = randomUUID();
    const expiresAt = new Date(Date.now() + config.sessionSeconds * 1000);
    const token = jwt.sign({ version }, config.jwtSecret, {
      algorithm: 'HS256',
      subject: String(user._id),
      jwtid: id,
      expiresIn: config.sessionSeconds,
      issuer,
      audience,
    });
    // One stable slot per existing signed cookie. A single-document replacement is
    // atomic: concurrent sign-ins cannot leave multiple live sessions in that slot.
    // The previous cookie selects a slot only; credentials are checked separately.
    await Session.replaceOne(
      { _id: id },
      { _id: id, userId: user._id, tokenVersion: version, expiresAt },
      { upsert: true, runValidators: true },
    );
    return { user: userView(user), token, replacedSessionId: previousId };
  }
  return {
    async register(input, previousToken) {
      const passwordHash = await bcrypt.hash(input.password, config.bcryptRounds);
      try {
        const user = await User.create({
          username: input.username,
          email: input.email,
          passwordHash,
        });
        return await startSession(user, previousToken);
      } catch (error) {
        if (error.code === 11000)
          throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
        throw error;
      }
    },
    async login(input, previousToken) {
      const user = await User.findOne({ email: input.email }).select('+passwordHash');
      const matches = await bcrypt.compare(input.password, user?.passwordHash || (await dummyHash));
      if (!user || !matches || Buffer.byteLength(input.password, 'utf8') > 72)
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
      return startSession(user, previousToken);
    },
    async authenticate(token) {
      const claims = verifiedClaims(token, config);
      const session = await Session.findOne({
        _id: claims.jti,
        userId: claims.sub,
        tokenVersion: claims.version ?? null,
        expiresAt: { $gt: new Date() },
      }).lean();
      if (!session) throw denied();
      const user = await User.findById(claims.sub);
      if (!user) throw denied();
      return {
        user: userView(user),
        sessionId: session._id,
        tokenVersion: session.tokenVersion ?? null,
        expiresAt: session.expiresAt,
      };
    },
    async logout(sessionId, tokenVersion) {
      // A logout already in flight must not delete a later sign-in's token.
      await Session.deleteOne({ _id: sessionId, tokenVersion });
    },
  };
}

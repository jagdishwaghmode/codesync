import { AppError } from '../utils/errors.js';

export function originGuard(config) {
  return (req, _res, next) => {
    const origin = req.get('origin');
    const mutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if ((origin && origin !== config.clientOrigin) || (mutation && !origin)) {
      return next(new AppError(403, 'ORIGIN_REJECTED', 'Request origin is not allowed.'));
    }
    if (mutation && req.get('content-type') && !req.is('application/json')) {
      return next(new AppError(415, 'JSON_REQUIRED', 'Use application/json.'));
    }
    next();
  };
}

export function requireAuth(auth, config) {
  return async (req, _res, next) => {
    try {
      req.auth = await auth.authenticate(req.cookies[config.cookieName]);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export const cookieOptions = (config) => ({
  httpOnly: true,
  secure: config.cookieSecure,
  sameSite: 'lax',
  path: '/',
});

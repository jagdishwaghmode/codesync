import { cookieOptions } from '../middleware/security.js';

export function authController(auth, config) {
  const signIn = (method, status) => async (req, res) => {
    const result = await auth[method](req.validated.body);
    // Signing in again replaces this browser's previous session.
    try {
      const previous = await auth.authenticate(req.cookies[config.cookieName]);
      await auth.logout(previous.sessionId);
      req.app.locals.io?.in(`session:${previous.sessionId}`).disconnectSockets(true);
    } catch (error) {
      if (error.status !== 401) throw error;
    }
    res.cookie(config.cookieName, result.token, {
      ...cookieOptions(config),
      maxAge: config.sessionSeconds * 1000,
    });
    res.status(status).json({ success: true, data: result.user });
  };
  return {
    register: signIn('register', 201),
    login: signIn('login', 200),
    me: (req, res) => res.json({ success: true, data: req.auth.user }),
    logout: async (req, res) => {
      await auth.logout(req.auth.sessionId);
      req.app.locals.io?.in(`session:${req.auth.sessionId}`).disconnectSockets(true);
      res.clearCookie(config.cookieName, cookieOptions(config));
      res.status(204).end();
    },
  };
}

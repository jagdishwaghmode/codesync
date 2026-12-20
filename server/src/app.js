import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { createAuthService } from './services/auth.service.js';
import { originGuard } from './middleware/security.js';
import { errorHandler, AppError } from './utils/errors.js';
import { apiRouter } from './routes/api.js';

export function createApp(config) {
  const app = express();
  app.locals.auth = createAuthService(config);
  app.disable('x-powered-by');
  app.use(helmet({ referrerPolicy: { policy: 'no-referrer' } }));
  app.use(originGuard(config));
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: {
        success: false,
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' },
      },
    }),
  );
  app.get('/api/health', (_request, response) =>
    response.json({ success: true, data: { status: 'ok' } }),
  );
  app.use('/api', apiRouter(app.locals.auth, config));
  app.use((_req, _res, next) => next(new AppError(404, 'NOT_FOUND', 'Endpoint not found.')));
  app.use(errorHandler);
  return app;
}

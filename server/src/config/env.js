import { z } from 'zod';

export function readConfig(env = process.env) {
  const values = z
    .object({
      NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
      PORT: z.coerce.number().int().min(1).max(65535).default(5000),
      MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\//),
      JWT_SECRET: z
        .string()
        .min(32)
        .refine((value) => !value.startsWith('replace-')),
      CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
    })
    .safeParse(env);
  if (!values.success)
    throw new Error(
      `Invalid configuration: ${values.error.issues.map((issue) => issue.path.join('.')).join(', ')}`,
    );
  const value = values.data;
  const origin = new URL(value.CLIENT_ORIGIN);
  if (origin.origin !== value.CLIENT_ORIGIN || !['http:', 'https:'].includes(origin.protocol)) {
    throw new Error('CLIENT_ORIGIN must be an HTTP(S) origin without a trailing slash or path.');
  }
  if (value.NODE_ENV === 'production' && origin.protocol !== 'https:')
    throw new Error('Production requires an HTTPS CLIENT_ORIGIN.');
  return {
    nodeEnv: value.NODE_ENV,
    port: value.PORT,
    mongoUri: value.MONGODB_URI,
    jwtSecret: value.JWT_SECRET,
    clientOrigin: value.CLIENT_ORIGIN,
    cookieName: value.NODE_ENV === 'production' ? '__Host-codesync' : 'codesync',
    cookieSecure: value.NODE_ENV === 'production',
    sessionSeconds: 8 * 60 * 60,
    bcryptRounds: 12,
    authLimit: 20,
    invitationLimit: 20,
  };
}

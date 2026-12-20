import { z } from 'zod';

const optionalEnv = (schema) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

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
      EXECUTION_PROVIDER_URL: optionalEnv(z.url()),
      EXECUTION_PROVIDER_TOKEN: optionalEnv(z.string().min(1)),
    })
    .refine(
      (value) => Boolean(value.EXECUTION_PROVIDER_URL) === Boolean(value.EXECUTION_PROVIDER_TOKEN),
      { message: 'Execution provider URL and token must be configured together.' },
    )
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
  if (value.NODE_ENV === 'production' && value.EXECUTION_PROVIDER_URL) {
    if (new URL(value.EXECUTION_PROVIDER_URL).protocol !== 'https:')
      throw new Error('Production execution providers must use HTTPS.');
  }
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
    executionProviderUrl: value.EXECUTION_PROVIDER_URL,
    executionProviderToken: value.EXECUTION_PROVIDER_TOKEN,
  };
}

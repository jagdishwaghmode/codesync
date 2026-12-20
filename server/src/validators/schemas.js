import { z } from 'zod';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i);
export const token = z.string().regex(/^[a-f\d]{64}$/);
export const languages = ['javascript', 'python', 'c', 'cpp', 'java', 'html', 'css', 'json'];
const password = z
  .string()
  .min(8)
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'Password must be at most 72 UTF-8 bytes.',
  );
const email = z.string().trim().toLowerCase().email().max(254);
export const register = z
  .object({
    username: z
      .string()
      .trim()
      .min(3)
      .max(32)
      .regex(/^[\p{L}\p{N}_ .-]+$/u),
    email,
    password,
  })
  .strict();
export const login = z.object({ email, password: z.string().min(1).max(256) }).strict();
export const workspace = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(500).default(''),
    defaultLanguage: z.enum(languages).default('javascript'),
  })
  .strict();
export const workspacePatch = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(500).optional(),
    defaultLanguage: z.enum(languages).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);
export const invitation = z
  .object({
    role: z.enum(['editor', 'viewer']),
    expiresInHours: z.number().int().min(1).max(168).default(24),
  })
  .strict();
export const idParams = z.object({ id: objectId }).strict();
export const revokeParams = z.object({ id: objectId, invitationId: objectId }).strict();
export const tokenParams = z.object({ token }).strict();
export const fileInput = z
  .object({
    parentId: objectId.nullable().default(null),
    name: z.string().trim().min(1).max(120),
    type: z.enum(['file', 'folder']),
  })
  .strict();
export const fileParams = z.object({ fileId: objectId }).strict();
export const renameInput = z.object({ name: z.string().trim().min(1).max(120) }).strict();
export const chatMessage = z.object({ content: z.string().trim().min(1).max(2000) }).strict();
export const executionInput = z
  .object({ fileId: objectId, source: z.string().max(65536) })
  .strict();
export const empty = z.object({}).strict();
export const listQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
    q: z.string().trim().max(100).default(''),
    scope: z.enum(['all', 'owned', 'joined']).default('all'),
  })
  .strict();

export function validate({ body = empty, params = empty, query = empty } = {}) {
  return (req, res, next) => {
    const parsed = z
      .object({ body, params, query })
      .safeParse({ body: req.body ?? {}, params: req.params, query: req.query });
    if (!parsed.success)
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please check your input.',
          fields: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      });
    req.validated = parsed.data;
    next();
  };
}

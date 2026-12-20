export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function publicError(error) {
  if (error instanceof AppError)
    return { status: error.status, code: error.code, message: error.message };
  if (error.code === 11000)
    return {
      status: 409,
      code: 'CONFLICT',
      message: 'A record with those details already exists.',
    };
  if (error.type === 'entity.too.large')
    return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request is too large.' };
  if (error.type === 'entity.parse.failed')
    return { status: 400, code: 'INVALID_JSON', message: 'Request must contain valid JSON.' };
  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong. Please try again.',
  };
}

export function errorHandler(error, _req, res, _next) {
  const result = publicError(error);
  if (result.status === 500) console.error('Request failed:', error.name);
  res
    .status(result.status)
    .json({ success: false, error: { code: result.code, message: result.message } });
}

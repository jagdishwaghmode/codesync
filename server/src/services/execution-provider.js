import { AppError } from '../utils/errors.js';

const output = (value) => (typeof value === 'string' ? value.slice(0, 20000) : '');

async function readJsonLimited(response) {
  if (!response.body) throw new Error('Missing response body.');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 65536) {
      await reader.cancel();
      throw new Error('Response too large.');
    }
    chunks.push(Buffer.from(value));
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export class HttpExecutionProvider {
  constructor(url, token) {
    this.url = url;
    this.token = token;
  }

  async execute({ source, language }) {
    let response;
    try {
      response = await fetch(this.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ source, language, timeoutMs: 10000 }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new AppError(
        502,
        'EXECUTION_PROVIDER_UNAVAILABLE',
        'The execution provider is unavailable.',
      );
    }
    if (!response.ok)
      throw new AppError(
        502,
        'EXECUTION_PROVIDER_ERROR',
        'The execution provider rejected the request.',
      );
    let result;
    try {
      result = await readJsonLimited(response);
    } catch {
      throw new AppError(
        502,
        'EXECUTION_PROVIDER_INVALID_RESPONSE',
        'The execution provider returned an invalid response.',
      );
    }
    if (!['completed', 'failed', 'timeout'].includes(result.status))
      throw new AppError(
        502,
        'EXECUTION_PROVIDER_INVALID_RESPONSE',
        'The execution provider returned an invalid status.',
      );
    return {
      status: result.status === 'completed' ? 'completed' : 'failed',
      stdout: output(result.stdout),
      stderr: output(result.stderr),
      executionTime: Number.isFinite(result.executionTime)
        ? Math.max(0, Math.min(60000, result.executionTime))
        : undefined,
    };
  }
}

export function createExecutionProvider(config) {
  return config.executionProviderUrl && config.executionProviderToken
    ? new HttpExecutionProvider(config.executionProviderUrl, config.executionProviderToken)
    : null;
}

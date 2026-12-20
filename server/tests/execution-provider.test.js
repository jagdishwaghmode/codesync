import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExecutionProvider } from '../src/services/execution-provider.js';
import { readConfig } from '../src/config/env.js';

afterEach(() => vi.unstubAllGlobals());

describe('remote execution provider adapter', () => {
  it('accepts empty optional provider fields in the generated environment file', () => {
    const config = readConfig({
      NODE_ENV: 'development',
      MONGODB_URI: 'mongodb://localhost/codesync',
      JWT_SECRET: 'test-only-secret-at-least-thirty-two-characters',
      EXECUTION_PROVIDER_URL: '',
      EXECUTION_PROVIDER_TOKEN: '',
    });
    expect(config.executionProviderUrl).toBeUndefined();
    expect(config.executionProviderToken).toBeUndefined();
  });

  it('stays disabled unless URL and token are both configured', () => {
    expect(createExecutionProvider({})).toBeNull();
    expect(createExecutionProvider({ executionProviderUrl: 'https://runner.example' })).toBeNull();
  });

  it('sends bounded source with bearer auth and returns normalized output', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ status: 'completed', stdout: '42\n', stderr: '', executionTime: 8 }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const provider = createExecutionProvider({
      executionProviderUrl: 'https://runner.example/run',
      executionProviderToken: 'runner-secret',
    });
    await expect(
      provider.execute({ source: 'print(42)', language: 'python' }),
    ).resolves.toMatchObject({
      status: 'completed',
      stdout: '42\n',
      executionTime: 8,
    });
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe('https://runner.example/run');
    expect(request.headers.Authorization).toBe('Bearer runner-secret');
    expect(JSON.parse(request.body)).toMatchObject({
      source: 'print(42)',
      language: 'python',
      timeoutMs: 10000,
    });
  });

  it('rejects non-JSON or oversized provider results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('x'.repeat(70000), { status: 200 })),
    );
    const provider = createExecutionProvider({
      executionProviderUrl: 'https://runner.example/run',
      executionProviderToken: 'runner-secret',
    });
    await expect(provider.execute({ source: '', language: 'javascript' })).rejects.toMatchObject({
      code: 'EXECUTION_PROVIDER_INVALID_RESPONSE',
    });
  });

  it('normalizes provider transport and HTTP failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network failure');
      }),
    );
    const provider = createExecutionProvider({
      executionProviderUrl: 'https://runner.example/run',
      executionProviderToken: 'runner-secret',
    });
    await expect(provider.execute({ source: '', language: 'javascript' })).rejects.toMatchObject({
      code: 'EXECUTION_PROVIDER_UNAVAILABLE',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('unavailable', { status: 503 })),
    );
    await expect(provider.execute({ source: '', language: 'javascript' })).rejects.toMatchObject({
      code: 'EXECUTION_PROVIDER_ERROR',
    });
  });

  it('rejects malformed JSON and invalid result statuses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{', { status: 200 })),
    );
    const provider = createExecutionProvider({
      executionProviderUrl: 'https://runner.example/run',
      executionProviderToken: 'runner-secret',
    });
    await expect(provider.execute({ source: '', language: 'javascript' })).rejects.toMatchObject({
      code: 'EXECUTION_PROVIDER_INVALID_RESPONSE',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ status: 'running', stdout: '', stderr: '' }), {
            status: 200,
          }),
      ),
    );
    await expect(provider.execute({ source: '', language: 'javascript' })).rejects.toMatchObject({
      code: 'EXECUTION_PROVIDER_INVALID_RESPONSE',
    });
  });

  it('normalizes timeout results and bounds output fields', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              status: 'timeout',
              stdout: 'x'.repeat(21000),
              stderr: 'y'.repeat(21000),
              executionTime: 70000,
            }),
            { status: 200 },
          ),
      ),
    );
    const provider = createExecutionProvider({
      executionProviderUrl: 'https://runner.example/run',
      executionProviderToken: 'runner-secret',
    });
    await expect(provider.execute({ source: '', language: 'javascript' })).resolves.toMatchObject({
      status: 'failed',
      stdout: 'x'.repeat(20000),
      stderr: 'y'.repeat(20000),
      executionTime: 60000,
    });
  });
});

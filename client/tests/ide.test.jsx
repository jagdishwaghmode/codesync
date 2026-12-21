import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useIdeRunner } from '../src/hooks/useIdeRunner';
import { api } from '../src/services/api';
import { runJavaScript } from '../src/ide/browser-runner';

vi.mock('../src/ide/browser-runner', () => ({
  runJavaScript: vi.fn(),
  previewDocument: vi.fn(),
}));
vi.mock('../src/services/api', () => ({
  api: { post: vi.fn() },
  errorMessage: (error) => error.message,
}));

const file = { id: 'file-1', name: 'main.js', language: 'javascript' };
const props = {
  workspaceId: 'workspace-1',
  activeFile: file,
  files: [file],
  documentState: { text: { toString: () => '' } },
  getSource: () => "console.log('Hello')",
  canEdit: true,
};

beforeEach(() => vi.clearAllMocks());

describe('project IDE', () => {
  it('runs JavaScript in the browser runner and shows its output without calling the provider', async () => {
    runJavaScript.mockImplementation(async (_source, onOutput) => {
      onOutput('stdout', 'Hello');
      return { status: 'completed', executionTime: 12 };
    });
    const { result } = renderHook(() => useIdeRunner(props));
    await act(async () => result.current.run());
    expect(runJavaScript).toHaveBeenCalledWith("console.log('Hello')", expect.any(Function));
    expect(api.post).not.toHaveBeenCalled();
    expect(result.current.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'stdout', text: 'Hello' }),
        expect.objectContaining({ kind: 'info', text: 'completed in 12 ms' }),
      ]),
    );
  });

  it('keeps viewer execution blocked from the terminal', async () => {
    const { result } = renderHook(() => useIdeRunner({ ...props, canEdit: false }));
    await act(async () => result.current.run());
    expect(runJavaScript).not.toHaveBeenCalled();
    expect(result.current.entries.at(-1).text).toMatch(/Only an owner or editor/);
  });

  it('lists project files, reads the open file, and clears the terminal', () => {
    const { result } = renderHook(() => useIdeRunner(props));
    act(() => result.current.command('files'));
    expect(result.current.entries.at(-1).text).toBe('main.js');
    act(() => result.current.command('cat'));
    expect(result.current.entries.at(-1).text).toBe("console.log('Hello')");
    act(() => result.current.command('clear'));
    expect(result.current.entries).toEqual([]);
  });

  it('shows a useful syntax error for invalid JSON without contacting the API', async () => {
    const jsonFile = { ...file, name: 'data.json', language: 'json' };
    const { result } = renderHook(() =>
      useIdeRunner({
        ...props,
        activeFile: jsonFile,
        documentState: { text: { toString: () => '{bad json' } },
        getSource: () => '{bad json',
      }),
    );
    await act(async () => result.current.run());
    expect(result.current.entries.at(-1).text).toMatch(/^Invalid JSON:/);
    expect(api.post).not.toHaveBeenCalled();
  });
});

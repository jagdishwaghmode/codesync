import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AuthPage from '../src/pages/AuthPage';
import Dashboard from '../src/pages/Dashboard';
import JoinPage from '../src/pages/JoinPage';
import WorkspacePage from '../src/pages/WorkspacePage';
import WorkspaceForm from '../src/components/workspace/WorkspaceForm';
import { ProtectedRoute } from '../src/App';
import { api, getData } from '../src/services/api';

const auth = vi.hoisted(() => ({
  user: null,
  loading: false,
  error: '',
  signIn: vi.fn(),
  logout: vi.fn(),
  retry: vi.fn(),
}));
const socketMock = vi.hoisted(() => ({
  connected: false,
  on: vi.fn(),
  off: vi.fn(),
  emit: vi.fn(),
  disconnect: vi.fn(),
}));
vi.mock('socket.io-client', () => ({ io: vi.fn(() => socketMock) }));
vi.mock('../src/hooks/useDocument', () => ({ useDocument: () => null }));
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => auth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('../src/services/api', () => ({
  api: { post: vi.fn(), patch: vi.fn() },
  getData: vi.fn(),
  errorMessage: (error) => error.message,
}));
vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
  Toaster: () => null,
}));

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = null;
  auth.loading = false;
  auth.error = '';
});
const mount = (component) => render(<MemoryRouter>{component}</MemoryRouter>);

describe('account forms and protected navigation', () => {
  it('requires email and password before login', async () => {
    mount(<AuthPage mode="login" />);
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter your email and password');
    expect(auth.signIn).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Email address')).toHaveAttribute('type', 'email');
  });
  it('submits credentials and shows the actual server failure', async () => {
    auth.signIn.mockRejectedValueOnce(new Error('Email or password is incorrect.'));
    mount(<AuthPage mode="login" />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'person@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong password' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(auth.signIn).toHaveBeenCalledWith('login', {
      email: 'person@example.com',
      password: 'wrong password',
    });
  });
  it('rejects passwords beyond bcrypt’s UTF-8 byte limit', async () => {
    mount(<AuthPage mode="register" />);
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'Developer' } });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'person@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: '😀'.repeat(19) } });
    fireEvent.submit(screen.getByRole('button', { name: 'Create account' }).closest('form'));
    expect(await screen.findByRole('alert')).toHaveTextContent('72 UTF-8 bytes');
    expect(auth.signIn).not.toHaveBeenCalled();
  });
  it('redirects anonymous visitors to login', async () => {
    render(
      <MemoryRouter initialEntries={['/private']}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/private" element={<div>Private content</div>} />
          </Route>
          <Route path="/login" element={<div>Login required</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Login required')).toBeInTheDocument();
    expect(screen.queryByText('Private content')).not.toBeInTheDocument();
  });
  it('shows session loading before rendering protected content', () => {
    auth.loading = true;
    mount(<ProtectedRoute />);
    expect(screen.getByRole('status')).toHaveTextContent('Checking your session');
  });
});

describe('workspace dashboard and dialogs (mocked API)', () => {
  beforeEach(() => {
    auth.user = { username: 'Ada' };
  });
  it('renders API-provided counts and workspace metadata', async () => {
    getData.mockResolvedValue({
      stats: { total: 1, owned: 1, joined: 0 },
      matched: 1,
      page: 1,
      limit: 12,
      items: [
        {
          id: 'abc',
          name: 'Parser project',
          description: 'Build a parser',
          role: 'owner',
          defaultLanguage: 'javascript',
          memberCount: 2,
          updatedAt: '2026-12-20T12:00:00Z',
        },
      ],
    });
    mount(<Dashboard />);
    expect(await screen.findByText('Parser project')).toBeInTheDocument();
    expect(screen.getByText('Build a parser')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Parser project' })).toHaveAttribute(
      'href',
      '/workspaces/abc',
    );
    expect(screen.getByText('Total workspaces').parentElement).toHaveTextContent('1');
  });
  it('shows an empty state without inventing workspaces', async () => {
    getData.mockResolvedValue({ stats: { total: 0, owned: 0, joined: 0 }, matched: 0, items: [] });
    mount(<Dashboard />);
    expect(await screen.findByText('Your next idea starts here')).toBeInTheDocument();
  });
  it('shows fetch failures and supports retry', async () => {
    getData
      .mockRejectedValueOnce(new Error('Connection failed'))
      .mockResolvedValue({ stats: { total: 0, owned: 0, joined: 0 }, matched: 0, items: [] });
    mount(<Dashboard />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Connection failed');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Your next idea starts here')).toBeInTheDocument();
  });
  it('creates a workspace with the entered fields', async () => {
    const onSaved = vi.fn();
    api.post.mockResolvedValue({ data: { data: { id: 'created' } } });
    mount(<WorkspaceForm onClose={vi.fn()} onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText('Workspace name'), { target: { value: 'New project' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Create workspace' }).closest('form'));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 'created' }));
    expect(api.post).toHaveBeenCalledWith('/workspaces', {
      name: 'New project',
      description: '',
      defaultLanguage: 'javascript',
    });
  });
  it('only accepts an invitation on a click and displays expired-link errors', async () => {
    api.post.mockRejectedValueOnce(new Error('This invitation is invalid, expired, or revoked.'));
    render(
      <MemoryRouter initialEntries={['/join/token']}>
        <Routes>
          <Route path="/join/:token" element={<JoinPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Accept invitation' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('expired');
  });
});

describe('workspace chat REST fallback (mocked API and socket)', () => {
  it('shows a persisted message while disconnected and deduplicates its later socket echo', async () => {
    auth.user = { id: 'user-1', username: 'Ada' };
    socketMock.connected = false;
    const message = {
      id: 'message-1',
      workspaceId: 'workspace-1',
      sender: { username: 'Ada' },
      content: 'Sent while offline',
      createdAt: '2026-12-21T12:00:00.000Z',
    };
    getData.mockImplementation((path) => {
      if (path.endsWith('/files') || path.endsWith('/messages') || path.endsWith('/members'))
        return Promise.resolve([]);
      return Promise.resolve({
        id: 'workspace-1',
        name: 'Test workspace',
        defaultLanguage: 'javascript',
        description: '',
        role: 'owner',
      });
    });
    api.post.mockResolvedValue({ data: { data: message } });

    render(
      <MemoryRouter initialEntries={['/workspaces/workspace-1']}>
        <Routes>
          <Route path="/workspaces/:id" element={<WorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(await screen.findByRole('textbox', { name: 'Message' }), {
      target: { value: message.content },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText(message.content)).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/workspaces/workspace-1/messages', {
      content: message.content,
    });
    const receive = socketMock.on.mock.calls.find(([event]) => event === 'chat:message')?.[1];
    expect(receive).toBeTypeOf('function');
    receive(message);
    expect(screen.getAllByText(message.content)).toHaveLength(1);
  });

  it('adds files created by another workspace member without a reload', async () => {
    auth.user = { id: 'user-1', username: 'Ada' };
    getData.mockImplementation((path) => {
      if (path.endsWith('/files') || path.endsWith('/messages') || path.endsWith('/members'))
        return Promise.resolve([]);
      return Promise.resolve({
        id: 'workspace-1',
        name: 'Test workspace',
        defaultLanguage: 'javascript',
        description: '',
        role: 'editor',
      });
    });

    render(
      <MemoryRouter initialEntries={['/workspaces/workspace-1']}>
        <Routes>
          <Route path="/workspaces/:id" element={<WorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Team room' });
    const receiveFile = socketMock.on.mock.calls.find(([event]) => event === 'file:changed')?.[1];
    expect(receiveFile).toBeTypeOf('function');
    await act(async () => {
      receiveFile({
        id: 'file-1',
        workspaceId: 'workspace-1',
        parentId: null,
        name: 'live.js',
        type: 'file',
        language: 'javascript',
      });
    });
    expect(document.querySelectorAll('.file-row button.file-open')).toHaveLength(1);
  });

  it('deduplicates a file event that arrives before its REST create response', async () => {
    auth.user = { id: 'user-1', username: 'Ada' };
    getData.mockImplementation((path) => {
      if (path.endsWith('/files') || path.endsWith('/messages') || path.endsWith('/members'))
        return Promise.resolve([]);
      return Promise.resolve({
        id: 'workspace-1',
        name: 'Test workspace',
        defaultLanguage: 'javascript',
        description: '',
        role: 'owner',
      });
    });
    vi.spyOn(window, 'prompt').mockReturnValue('live.js');
    let resolveCreate;
    api.post.mockImplementationOnce(() => new Promise((resolve) => (resolveCreate = resolve)));

    render(
      <MemoryRouter initialEntries={['/workspaces/workspace-1']}>
        <Routes>
          <Route path="/workspaces/:id" element={<WorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: 'Team room' });
    fireEvent.click(screen.getByTitle('New file'));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const file = {
      id: 'file-1',
      workspaceId: 'workspace-1',
      parentId: null,
      name: 'live.js',
      type: 'file',
      language: 'javascript',
    };
    const receiveFile = socketMock.on.mock.calls.find(([event]) => event === 'file:changed')?.[1];
    await act(async () => receiveFile(file));
    await act(async () => resolveCreate({ data: { data: file } }));
    await waitFor(() =>
      expect(document.querySelectorAll('.file-row button.file-open')).toHaveLength(1),
    );
    vi.restoreAllMocks();
  });
});

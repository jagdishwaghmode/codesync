import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  ArrowLeft,
  FilePlus2,
  FolderPlus,
  Play,
  LogOut,
  Settings,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage, getData } from '../services/api';
import { ErrorState, Loading } from '../components/common/Feedback';
import Dialog from '../components/common/Dialog';
import WorkspaceForm, { languages } from '../components/workspace/WorkspaceForm';
import InviteDialog from '../components/workspace/InviteDialog';
import CodeEditor from '../components/editor/CodeEditor';
import VideoCall from '../components/workspace/VideoCall';
import { useDocument } from '../hooks/useDocument';
import { useAuth } from '../context/AuthContext';

function upsertFile(files, file) {
  return files.some((item) => item.id === file.id)
    ? files.map((item) => (item.id === file.id ? file : item))
    : [...files, file];
}

function FileTree({
  files,
  parentId = null,
  activeId,
  onOpen,
  onRename,
  onDelete,
  canEdit,
  depth = 0,
}) {
  return files
    .filter((file) => file.parentId === parentId)
    .map((file) => (
      <div key={file.id}>
        <div
          className={`file-row ${activeId === file.id ? 'active' : ''}`}
          style={{ paddingLeft: 10 + depth * 15 }}
        >
          <button className="file-open" onClick={() => file.type === 'file' && onOpen(file)}>
            {file.type === 'folder' ? '▸' : '◇'} {file.name}
          </button>
          {canEdit && (
            <>
              <button aria-label={`Rename ${file.name}`} onClick={() => onRename(file)}>
                ✎
              </button>
              <button aria-label={`Delete ${file.name}`} onClick={() => onDelete(file)}>
                ×
              </button>
            </>
          )}
        </div>
        {file.type === 'folder' && (
          <FileTree
            files={files}
            parentId={file.id}
            activeId={activeId}
            onOpen={onOpen}
            onRename={onRename}
            onDelete={onDelete}
            canEdit={canEdit}
            depth={depth + 1}
          />
        )}
      </div>
    ));
}

export default function WorkspacePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [workspace, setWorkspace] = useState(null);
  const [members, setMembers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [messageDraft, setMessageDraft] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [execution, setExecution] = useState(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [dialog, setDialog] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const { user } = useAuth();
  const [files, setFiles] = useState([]);
  const [activeFile, setActiveFile] = useState(null);
  const [socket, setSocket] = useState(null);
  const documentState = useDocument(socket, activeFile, user);
  const canEdit = workspace?.role === 'owner' || workspace?.role === 'editor';
  useEffect(() => {
    const connection = io({ withCredentials: true, transports: ['websocket'] });
    setSocket(connection);
    return () => {
      connection.disconnect();
      setSocket(null);
    };
  }, [user?.id]);
  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    getData(`/workspaces/${id}/files`, { signal: controller.signal })
      .then((result) => {
        setFiles(result);
        setActiveFile(
          (current) =>
            result.find((file) => file.id === current?.id && file.type === 'file') ||
            result.find((file) => file.type === 'file') ||
            null,
        );
      })
      .catch((failure) => {
        if (!controller.signal.aborted) toast.error(errorMessage(failure));
      });
    return () => controller.abort();
  }, [id, revision, user?.id]);
  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    getData(`/workspaces/${id}/messages`, { signal: controller.signal })
      .then((result) => setMessages(result))
      .catch((failure) => {
        if (!controller.signal.aborted) toast.error(errorMessage(failure));
      });
    return () => controller.abort();
  }, [id, user?.id]);
  useEffect(() => {
    if (!socket || !workspace) return undefined;
    socket.emit('workspace:join', { workspaceId: id });
    return () => {
      socket.emit('workspace:leave', { workspaceId: id });
    };
  }, [socket, id, workspace]);
  useEffect(() => {
    if (!socket) return undefined;
    const changed = (file) => {
      if (file.workspaceId === id) setFiles((current) => upsertFile(current, file));
    };
    const deleted = ({ deletedIds }) => {
      setFiles((current) => current.filter((file) => !deletedIds.includes(file.id)));
      setActiveFile((current) => (current && deletedIds.includes(current.id) ? null : current));
    };
    socket.on('file:changed', changed);
    socket.on('file:deleted', deleted);
    return () => {
      socket.off('file:changed', changed);
      socket.off('file:deleted', deleted);
    };
  }, [socket, id]);
  useEffect(() => {
    if (!socket) return undefined;
    const receive = (message) => {
      if (message.workspaceId === id)
        setMessages((current) =>
          current.some((item) => item.id === message.id) ? current : [...current, message],
        );
    };
    socket.on('chat:message', receive);
    return () => socket.off('chat:message', receive);
  }, [socket, id]);
  async function createEntry(type, parentId = null) {
    const name = window.prompt(
      type === 'folder' ? 'Folder name' : 'File name',
      type === 'file' ? 'main.js' : '',
    );
    if (!name) return;
    try {
      const { data } = await api.post(`/workspaces/${id}/files`, { name, type, parentId });
      setFiles((current) => upsertFile(current, data.data));
      if (type === 'file') setActiveFile(data.data);
    } catch (failure) {
      toast.error(errorMessage(failure));
    }
  }
  async function renameEntry(file) {
    const name = window.prompt('New name', file.name);
    if (!name || name === file.name) return;
    try {
      const { data } = await api.patch(`/files/${file.id}`, { name });
      setFiles((current) => current.map((item) => (item.id === file.id ? data.data : item)));
      setActiveFile((current) => (current?.id === file.id ? data.data : current));
    } catch (failure) {
      toast.error(errorMessage(failure));
    }
  }
  async function deleteEntry(file) {
    if (!window.confirm(`Delete ${file.name} and everything inside it?`)) return;
    try {
      const { data } = await api.delete(`/files/${file.id}`);
      setFiles((current) => current.filter((item) => !data.data.deletedIds.includes(item.id)));
      setActiveFile((current) =>
        current && data.data.deletedIds.includes(current.id) ? null : current,
      );
    } catch (failure) {
      toast.error(errorMessage(failure));
    }
  }
  async function sendMessage(event) {
    event.preventDefault();
    const content = messageDraft.trim();
    if (!content || sendingMessage) return;
    setSendingMessage(true);
    try {
      const { data } = await api.post(`/workspaces/${id}/messages`, { content });
      const message = data.data;
      setMessages((current) =>
        current.some((item) => item.id === message.id) ? current : [...current, message],
      );
      setMessageDraft('');
    } catch (failure) {
      toast.error(errorMessage(failure));
    } finally {
      setSendingMessage(false);
    }
  }
  async function runActiveFile() {
    if (!activeFile || !documentState || running) return;
    setRunning(true);
    setExecution(null);
    try {
      const { data } = await api.post(`/workspaces/${id}/executions`, {
        fileId: activeFile.id,
        source: documentState.text.toString(),
      });
      setExecution(data.data);
    } catch (failure) {
      toast.error(errorMessage(failure));
    } finally {
      setRunning(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    setWorkspace(null);
    setMembers([]);
    setError('');
    Promise.all([
      getData(`/workspaces/${id}`, { signal: controller.signal }),
      getData(`/workspaces/${id}/members`, { signal: controller.signal }),
    ])
      .then(([workspace, members]) => {
        setWorkspace(workspace);
        setMembers(members);
        setError('');
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [id, revision, user?.id]);
  async function remove() {
    setBusy(true);
    setActionError('');
    try {
      if (workspace.role === 'owner') await api.delete(`/workspaces/${id}`);
      else await api.post(`/workspaces/${id}/leave`, {});
      toast.success(workspace.role === 'owner' ? 'Workspace deleted' : 'You left the workspace');
      navigate('/dashboard');
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  if (error)
    return (
      <ErrorState
        message={error}
        retry={() => {
          setError('');
          setRevision((value) => value + 1);
        }}
      />
    );
  if (!workspace) return <Loading />;
  const owner = workspace.role === 'owner';
  return (
    <>
      <Link className="back-link" to="/dashboard">
        <ArrowLeft size={16} />
        All workspaces
      </Link>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{languages[workspace.defaultLanguage]} WORKSPACE</span>
          <h1>{workspace.name}</h1>
          <p className="muted">{workspace.description || 'A shared space for your next idea.'}</p>
          <p className="muted small-text">
            Owner: {members.find((member) => member.role === 'owner')?.username || 'Loading…'}
          </p>
        </div>
        <div className="button-row">
          {owner && (
            <>
              <button className="button secondary" onClick={() => setDialog('settings')}>
                <Settings size={17} />
                Settings
              </button>
              <button className="button primary" onClick={() => setDialog('invite')}>
                <UserPlus size={17} />
                Invite
              </button>
            </>
          )}
        </div>
      </div>
      <div className="workspace-detail">
        <section className="collab-editor panel">
          <aside className="file-sidebar">
            <div className="panel-heading">
              <h2>Files</h2>
              {canEdit && (
                <span>
                  <button title="New file" onClick={() => createEntry('file')}>
                    <FilePlus2 size={16} />
                  </button>
                  <button title="New folder" onClick={() => createEntry('folder')}>
                    <FolderPlus size={16} />
                  </button>
                </span>
              )}
            </div>
            {files.length ? (
              <FileTree
                files={files}
                activeId={activeFile?.id}
                onOpen={setActiveFile}
                onRename={renameEntry}
                onDelete={deleteEntry}
                canEdit={canEdit}
              />
            ) : (
              <p className="muted">No files yet.</p>
            )}
            <span className="badge">Your role: {workspace.role}</span>
          </aside>
          <div className="editor-area">
            <div className="editor-toolbar">
              <strong>{activeFile?.name || 'No file selected'}</strong>
              <div className="editor-toolbar-actions">
                <span className="muted">{socket?.connected ? 'Live' : 'Connecting…'}</span>
                {canEdit && (
                  <button
                    className="button primary run-button"
                    disabled={!documentState || running}
                    onClick={runActiveFile}
                  >
                    <Play size={14} />
                    {running ? 'Running…' : 'Run'}
                  </button>
                )}
              </div>
            </div>
            {activeFile && documentState ? (
              <CodeEditor documentState={documentState} file={activeFile} readOnly={!canEdit} />
            ) : (
              <div className="editor-placeholder">
                Choose a file to edit. Changes sync live with workspace members.
              </div>
            )}
            {execution && (
              <section className="execution-output" aria-live="polite">
                <div>
                  <strong>Run {execution.status}</strong>
                  {execution.executionTime != null && <span>{execution.executionTime} ms</span>}
                </div>
                {execution.stdout && <pre>{execution.stdout}</pre>}
                {execution.stderr && <pre className="execution-error">{execution.stderr}</pre>}
              </section>
            )}
          </div>
        </section>
        <div className="workspace-rail">
          <section className="panel">
            <div className="panel-heading">
              <h2>
                <Users size={18} />
                Members
              </h2>
              <span className="badge">{members.length}</span>
            </div>
            <ul className="members-list">
              {members.map((member) => (
                <li key={member.userId}>
                  <span className="avatar">{member.username.slice(0, 2).toUpperCase()}</span>
                  <strong>{member.username}</strong>
                  <span className="badge">{member.role}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="panel collaboration-panel">
            <div className="panel-heading">
              <h2>Team room</h2>
              <span className="badge">Live</span>
            </div>
            <VideoCall socket={socket} workspaceId={id} username={user?.username || 'You'} />
            <div className="chat-panel">
              <h3>Chat</h3>
              <div className="chat-messages" aria-live="polite" aria-relevant="additions">
                {messages.length ? (
                  messages.map((message) => (
                    <article className="chat-message" key={message.id}>
                      <div>
                        <strong>{message.sender.username}</strong>
                        <time>
                          {new Date(message.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </time>
                      </div>
                      <p>{message.content}</p>
                    </article>
                  ))
                ) : (
                  <p className="muted">No messages yet. Start the conversation.</p>
                )}
              </div>
              <form className="chat-form" onSubmit={sendMessage}>
                <input
                  aria-label="Message"
                  maxLength={2000}
                  value={messageDraft}
                  onChange={(event) => setMessageDraft(event.target.value)}
                  placeholder="Message your team…"
                />
                <button
                  className="button primary"
                  disabled={sendingMessage || !messageDraft.trim()}
                >
                  {sendingMessage ? 'Sending…' : 'Send'}
                </button>
              </form>
            </div>
          </section>
        </div>
      </div>
      <div className="danger-zone">
        <div>
          <h3>{owner ? 'Delete workspace' : 'Leave workspace'}</h3>
          <p className="muted">
            {owner
              ? 'Permanently removes this workspace and its related data.'
              : 'You will need another active invitation to rejoin.'}
          </p>
        </div>
        <button
          className="button danger"
          onClick={() => {
            setActionError('');
            setDialog('remove');
          }}
        >
          {owner ? <Trash2 size={17} /> : <LogOut size={17} />}
          {owner ? 'Delete workspace' : 'Leave workspace'}
        </button>
      </div>
      {dialog === 'settings' && (
        <WorkspaceForm
          workspace={workspace}
          onClose={() => setDialog('')}
          onSaved={(updated) => {
            setWorkspace(updated);
            setDialog('');
            toast.success('Workspace updated');
          }}
        />
      )}
      {dialog === 'invite' && <InviteDialog workspace={workspace} onClose={() => setDialog('')} />}
      {dialog === 'remove' && (
        <Dialog
          title={owner ? 'Delete this workspace?' : 'Leave this workspace?'}
          busy={busy}
          onClose={() => setDialog('')}
        >
          <p className="muted">
            {owner
              ? `“${workspace.name}” and its related data will be permanently removed. This cannot be undone.`
              : `You will lose access to “${workspace.name}”.`}
          </p>
          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          <div className="dialog-actions">
            <button className="button secondary" disabled={busy} onClick={() => setDialog('')}>
              Cancel
            </button>
            <button className="button danger" disabled={busy} onClick={remove}>
              {busy ? 'Please wait…' : owner ? 'Delete permanently' : 'Leave workspace'}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

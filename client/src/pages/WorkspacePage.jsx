import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Code2, LogOut, Settings, Trash2, UserPlus, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, errorMessage, getData } from '../services/api';
import { ErrorState, Loading } from '../components/common/Feedback';
import Dialog from '../components/common/Dialog';
import WorkspaceForm, { languages } from '../components/workspace/WorkspaceForm';
import InviteDialog from '../components/workspace/InviteDialog';

export default function WorkspacePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [workspace, setWorkspace] = useState(null);
  const [members, setMembers] = useState([]);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [dialog, setDialog] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getData(`/workspaces/${id}`, { signal: controller.signal }),
      getData(`/workspaces/${id}/members`, { signal: controller.signal }),
    ])
      .then(([workspace, members]) => {
        setWorkspace(workspace);
        setMembers(members);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [id, revision]);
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
        <section className="panel editor-coming">
          <Code2 size={40} />
          <span className="eyebrow">WORKSPACE READY</span>
          <h2>Your team’s next chapter</h2>
          <p>
            Your workspace and membership are saved. The collaborative editor will be added in the
            next development phase.
          </p>
          <span className="badge">Your role: {workspace.role}</span>
        </section>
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

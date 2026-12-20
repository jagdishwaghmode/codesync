import { useEffect, useState } from 'react';
import { Copy, Link2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import Dialog from '../common/Dialog';
import { api, errorMessage, getData } from '../../services/api';

export default function InviteDialog({ workspace, onClose }) {
  const [links, setLinks] = useState([]);
  const [url, setUrl] = useState('');
  const [newId, setNewId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    getData(`/workspaces/${workspace.id}/invitations`, { signal: controller.signal })
      .then(setLinks)
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      });
    return () => controller.abort();
  }, [workspace.id]);
  async function create(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = (
        await api.post(`/workspaces/${workspace.id}/invitations`, {
          ...data,
          expiresInHours: Number(data.expiresInHours),
        })
      ).data.data;
      setUrl(result.url);
      setNewId(result.id);
      setLinks((links) => [result, ...links]);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id) {
    setBusy(true);
    setError('');
    try {
      await api.delete(`/workspaces/${workspace.id}/invitations/${id}`);
      setLinks((links) => links.filter((link) => link.id !== id));
      if (id === newId) setUrl('');
      toast.success('Invitation revoked');
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error('Select and copy the link manually.');
    }
  }
  return (
    <Dialog title="Invite collaborators" onClose={onClose} busy={busy}>
      <p className="muted">
        Anyone with an active link and a CodeSync account can join. Share it with people you trust.
      </p>
      <form onSubmit={create}>
        <label>
          Permission
          <select name="role">
            <option value="editor">Editor — can edit files</option>
            <option value="viewer">Viewer — read-only</option>
          </select>
        </label>
        <label>
          Link expires in
          <select name="expiresInHours">
            <option value="24">24 hours</option>
            <option value="1">1 hour</option>
            <option value="168">7 days</option>
          </select>
        </label>
        <button className="button primary" disabled={busy}>
          <Link2 size={17} />
          {busy ? 'Please wait…' : 'Generate invitation'}
        </button>
      </form>
      {url && (
        <div className="generated-link">
          <label>
            Copy this link now
            <input
              aria-label="Invitation link"
              readOnly
              value={url}
              onFocus={(event) => event.target.select()}
            />
          </label>
          <button className="icon-button" aria-label="Copy invitation link" onClick={copy}>
            <Copy size={18} />
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <h3 className="section-label">Active invitations</h3>
      <p className="muted small-text">
        Existing links cannot be retrieved; you can revoke them below.
      </p>
      <ul className="invitation-list">
        {links.map((link) => (
          <li key={link.id}>
            <div>
              <strong>{link.role}</strong>
              <small>Expires {new Date(link.expiresAt).toLocaleString()}</small>
            </div>
            <button
              disabled={busy}
              className="icon-button"
              aria-label={`Revoke ${link.role} invitation`}
              onClick={() => revoke(link.id)}
            >
              <X size={17} />
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

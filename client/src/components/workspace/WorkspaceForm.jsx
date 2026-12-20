import { useState } from 'react';
import Dialog from '../common/Dialog';
import { api, errorMessage } from '../../services/api';

export const languages = {
  javascript: 'JavaScript',
  python: 'Python',
  c: 'C',
  cpp: 'C++',
  java: 'Java',
  html: 'HTML',
  css: 'CSS',
  json: 'JSON',
};

export default function WorkspaceForm({ workspace, onClose, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const values = Object.fromEntries(new FormData(event.currentTarget));
      const result = workspace
        ? await api.patch(`/workspaces/${workspace.id}`, values)
        : await api.post('/workspaces', values);
      onSaved(result.data.data);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={workspace ? 'Workspace settings' : 'Create a workspace'}
      onClose={onClose}
      busy={busy}
    >
      <p className="muted">Give your next idea a place to grow.</p>
      <form onSubmit={submit}>
        <label>
          Workspace name
          <input
            name="name"
            defaultValue={workspace?.name}
            placeholder="e.g. Weekend experiments"
            minLength={1}
            maxLength={100}
            required
            autoFocus
          />
        </label>
        <label>
          Description <span className="muted">(optional)</span>
          <textarea
            name="description"
            defaultValue={workspace?.description}
            placeholder="What are you building?"
            maxLength={500}
            rows={3}
          />
        </label>
        <label>
          Default language
          <select name="defaultLanguage" defaultValue={workspace?.defaultLanguage || 'javascript'}>
            {Object.entries(languages).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? 'Saving…' : workspace ? 'Save changes' : 'Create workspace'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { api, errorMessage } from '../services/api';

export default function JoinPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function accept() {
    setBusy(true);
    setError('');
    try {
      const result = await api.post(`/invitations/${token}/accept`, {});
      navigate(`/workspaces/${result.data.data.id}`, { replace: true });
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="join-card panel">
      <span className="file-icon">
        <UserPlus size={28} />
      </span>
      <span className="eyebrow">BETTER TOGETHER</span>
      <h1>You’re invited.</h1>
      <p className="muted">
        Join a shared coding workspace. Your permission is set by the invitation; joining again will
        preserve your current role.
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="button primary" disabled={busy} onClick={accept}>
        {busy ? 'Joining…' : 'Accept invitation'}
      </button>
      <Link className="back-link" to="/dashboard">
        Back to your workspaces
      </Link>
    </section>
  );
}

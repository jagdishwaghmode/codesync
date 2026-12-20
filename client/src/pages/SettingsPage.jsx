import { useAuth } from '../context/AuthContext';

export default function SettingsPage() {
  const { user } = useAuth();
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR ACCOUNT</span>
          <h1>Account details</h1>
          <p className="muted">The identity you bring to every workspace.</p>
        </div>
      </div>
      <section className="panel account-panel">
        <span className="avatar large">{user.username.slice(0, 2).toUpperCase()}</span>
        <dl>
          <dt>Username</dt>
          <dd>{user.username}</dd>
          <dt>Email</dt>
          <dd>{user.email}</dd>
          <dt>Member since</dt>
          <dd>{new Date(user.createdAt).toLocaleDateString()}</dd>
        </dl>
        <p className="muted small-text">
          Profile editing and password reset are not available in this version.
        </p>
      </section>
    </>
  );
}

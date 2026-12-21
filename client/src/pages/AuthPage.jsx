import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Braces, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../services/api';
import { Logo } from '../components/layout/Layout';
import { Loading } from '../components/common/Feedback';
import ThemeToggle from '../components/common/ThemeToggle';

export default function AuthPage({ mode }) {
  const register = mode === 'register';
  const { user, loading, signIn } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const requested = location.state?.from;
  const destination =
    typeof requested === 'string' &&
    /^\/(?:join\/[a-f\d]{64}|dashboard|workspaces\/[a-f\d]{24})$/.test(requested)
      ? requested
      : '/dashboard';
  if (loading) return <Loading label="Checking your session…" />;
  if (user) return <Navigate to={destination} replace />;
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (!values.email.trim() || !values.password) return setError('Enter your email and password.');
    if (
      register &&
      (values.password.length < 8 || new TextEncoder().encode(values.password).length > 72)
    )
      return setError('Use at least 8 characters and at most 72 UTF-8 bytes for your password.');
    setError('');
    setBusy(true);
    try {
      await signIn(mode, values);
      navigate(destination, { replace: true });
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <section className="auth-story">
        <Logo />
        <div>
          <span className="eyebrow">A SPACE TO BUILD TOGETHER</span>
          <h1>
            Good code.
            <br />
            Better company.
          </h1>
          <p>Bring your team, your ideas, and your next challenge into one shared workspace.</p>
          <div className="code-art" aria-hidden="true">
            <Braces size={34} />
            <code>
              <span>// every great idea starts here</span>
              <br />
              const workspace = {'{'}
              <br />
              &nbsp; curiosity: true,
              <br />
              &nbsp; possibilities: Infinity
              <br />
              {'}'};
            </code>
          </div>
        </div>
        <small>CodeSync · Made for developers</small>
      </section>
      <section className="auth-form-side">
        <div className="auth-theme-toggle">
          <ThemeToggle />
        </div>
        <div className="auth-form">
          <span className="eyebrow">LET’S GET STARTED</span>
          <h2>{register ? 'Create your account' : 'Welcome back'}</h2>
          <p className="muted">
            {register
              ? 'Your next project deserves a shared space.'
              : 'Your workspaces are waiting for you.'}
          </p>
          <form onSubmit={submit}>
            {register && (
              <label>
                Username
                <input
                  name="username"
                  autoComplete="username"
                  minLength={3}
                  maxLength={32}
                  placeholder="How should we call you?"
                  required
                />
              </label>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                placeholder="you@example.com"
                required
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                minLength={register ? 8 : undefined}
                maxLength={256}
                placeholder={register ? 'At least 8 characters' : 'Enter your password'}
                required
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary full" disabled={busy}>
              {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
              <ArrowRight size={17} />
            </button>
          </form>
          <p className="auth-switch">
            {register ? 'Already have an account?' : 'New to CodeSync?'}{' '}
            <Link to={register ? '/login' : '/register'} state={{ from: destination }}>
              {register ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
          <p className="secure-note">
            <ShieldCheck size={15} />
            Your workspace is private until you invite someone.
          </p>
        </div>
      </section>
    </div>
  );
}

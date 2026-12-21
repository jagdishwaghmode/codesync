import { Link } from 'react-router-dom';
import { ArrowRight, FolderCode, ShieldCheck, Users } from 'lucide-react';
import { Logo } from '../components/layout/Layout';
import { useAuth } from '../context/AuthContext';
import ThemeToggle from '../components/common/ThemeToggle';

export default function LandingPage() {
  const { user } = useAuth();
  return (
    <div className="landing">
      <header>
        <Logo />
        <div className="header-actions">
          <ThemeToggle />
          <Link className="button secondary" to={user ? '/dashboard' : '/login'}>
            {user ? 'Your dashboard' : 'Sign in'}
            <ArrowRight size={16} />
          </Link>
        </div>
      </header>
      <main>
        <span className="eyebrow">LESS FRICTION. MORE BUILDING.</span>
        <h1>
          A shared space.
          <br />
          <span>Endless possibilities.</span>
        </h1>
        <p>Create a workspace, bring your people, and make room for the next great idea.</p>
        <Link className="button primary" to={user ? '/dashboard' : '/register'}>
          {user ? 'Open your workspaces' : 'Create your workspace'}
          <ArrowRight size={18} />
        </Link>
        <div className="landing-features">
          <article>
            <FolderCode />
            <h2>Make it yours</h2>
            <p>Organize projects with a name, a description, and your language of choice.</p>
          </article>
          <article>
            <Users />
            <h2>Bring your team</h2>
            <p>Invite collaborators with an expiring link. Choose editor or viewer access.</p>
          </article>
          <article>
            <ShieldCheck />
            <h2>Stay in control</h2>
            <p>Private workspaces, clear permissions, and secure account sessions.</p>
          </article>
        </div>
      </main>
      <footer>CodeSync · Built for shared ideas.</footer>
    </div>
  );
}

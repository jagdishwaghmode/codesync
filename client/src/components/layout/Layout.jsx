import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Code2, LayoutGrid, LogOut, Settings, Terminal } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../services/api';
import ThemeToggle from '../common/ThemeToggle';

export function Logo() {
  return (
    <Link className="logo" to="/">
      <span className="logo-mark">
        <Code2 size={21} />
      </span>
      CodeSync<span className="logo-dot">.</span>
    </Link>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  async function signOut() {
    try {
      await logout();
      navigate('/login');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Logo />
        <div className="sidebar-label">YOUR SPACE</div>
        <nav aria-label="Main navigation">
          <NavLink to="/dashboard">
            <LayoutGrid size={18} />
            Workspaces
          </NavLink>
          <NavLink to="/settings">
            <Settings size={18} />
            Account
          </NavLink>
        </nav>
        <div className="sidebar-note">
          <Terminal size={22} />
          <p>
            Great things start
            <br />
            with a shared idea.
          </p>
        </div>
        <div className="profile">
          <span className="avatar">{user.username.slice(0, 2).toUpperCase()}</span>
          <div>
            <strong>{user.username}</strong>
            <small>Your personal account</small>
          </div>
          <button className="icon-button" aria-label="Sign out" onClick={signOut}>
            <LogOut size={18} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="app-header">
          <span>
            Personal workspace <span className="slash">/</span> <strong>CodeSync</strong>
          </span>
          <div className="header-actions">
            <ThemeToggle />
            <Link className="header-account" to="/settings">
              <span className="avatar small">{user.username.slice(0, 1).toUpperCase()}</span>
              {user.username}
            </Link>
          </div>
        </header>
        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

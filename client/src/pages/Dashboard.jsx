import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Code2, FolderCode, Plus, Search, Users } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { errorMessage, getData } from '../services/api';
import { ErrorState } from '../components/common/Feedback';
import WorkspaceForm, { languages } from '../components/workspace/WorkspaceForm';

export default function Dashboard() {
  const { user } = useAuth();
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [creating, setCreating] = useState(false);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setError('');
      getData('/workspaces', { params: { q: query, scope, page }, signal: controller.signal })
        .then(setResult)
        .catch((error) => {
          if (!controller.signal.aborted) setError(errorMessage(error));
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, scope, page, revision]);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR DEVELOPMENT SPACE</span>
          <h1>
            Workspaces<span className="heading-dot">.</span>
          </h1>
          <p className="muted">Welcome back, {user.username}. Pick up where you left off.</p>
        </div>
        <button className="button primary" onClick={() => setCreating(true)}>
          <Plus size={18} />
          New workspace
        </button>
      </div>
      <div className="stats">
        {[
          ['Total workspaces', result?.stats.total, FolderCode],
          ['Owned by you', result?.stats.owned, Code2],
          ['Joined workspaces', result?.stats.joined, Users],
        ].map(([label, value, Icon]) => (
          <div className="stat" key={label}>
            <span>{label}</span>
            <div>
              <strong>{value ?? '—'}</strong>
              <Icon size={21} />
            </div>
          </div>
        ))}
      </div>
      <div className="list-heading">
        <div>
          <h2>Your projects</h2>
          <p className="muted small-text">Sorted by your most recent visit</p>
        </div>
        <div className="search">
          <Search size={17} />
          <input
            aria-label="Search workspaces"
            placeholder="Search workspaces…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>
      <div className="filters" aria-label="Workspace filters">
        {[
          ['all', 'All workspaces'],
          ['owned', 'Owned'],
          ['joined', 'Joined'],
        ].map(([value, label]) => (
          <button
            key={value}
            aria-pressed={scope === value}
            className={scope === value ? 'selected' : ''}
            onClick={() => {
              setScope(value);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {error ? (
        <ErrorState message={error} retry={() => setRevision((value) => value + 1)} />
      ) : loading ? (
        <div className="workspace-grid" aria-label="Loading workspaces" role="status">
          {[1, 2, 3].map((id) => (
            <div className="skeleton" key={id} />
          ))}
        </div>
      ) : result?.items.length ? (
        <>
          <div className="workspace-grid">
            {result.items.map((workspace) => (
              <motion.article
                key={workspace.id}
                className="workspace-card"
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
              >
                <div className="card-top">
                  <span className={`file-icon lang-${workspace.defaultLanguage}`}>
                    <Code2 size={23} />
                  </span>
                  <span className="badge">{workspace.role}</span>
                </div>
                <Link className="workspace-link" to={`/workspaces/${workspace.id}`}>
                  <h3>{workspace.name}</h3>
                  <ArrowUpRight size={18} />
                </Link>
                <p className="workspace-description">
                  {workspace.description || 'A fresh space for your next idea.'}
                </p>
                <div className="card-meta">
                  <span>
                    <i className={`language-dot lang-${workspace.defaultLanguage}`} />
                    {languages[workspace.defaultLanguage]}
                  </span>
                  <span>
                    <Users size={14} />
                    {workspace.memberCount}
                  </span>
                </div>
                <div className="card-footer">
                  Updated {new Date(workspace.updatedAt).toLocaleDateString()}
                  <span>{workspace.lastAccessedAt ? 'Recently visited' : 'Ready to open'}</span>
                </div>
              </motion.article>
            ))}
          </div>
          <div className="pagination">
            <button
              className="button secondary"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <span>
              Page {page} of {Math.max(1, Math.ceil(result.matched / result.limit))}
            </span>
            <button
              className="button secondary"
              disabled={page * result.limit >= result.matched}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </>
      ) : (
        <div className="empty-state">
          <FolderCode size={40} />
          <h3>
            {query || scope !== 'all' ? 'No matching workspaces' : 'Your next idea starts here'}
          </h3>
          <p>
            {query || scope !== 'all'
              ? 'Try another search or filter.'
              : 'Create your first workspace, then invite a collaborator.'}
          </p>
          {!query && scope === 'all' && (
            <button className="button primary" onClick={() => setCreating(true)}>
              <Plus size={17} />
              Create workspace
            </button>
          )}
        </div>
      )}
      {creating && (
        <WorkspaceForm
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            setPage(1);
            setScope('all');
            setQuery('');
            setRevision((value) => value + 1);
            toast.success('Workspace created');
          }}
        />
      )}
    </>
  );
}

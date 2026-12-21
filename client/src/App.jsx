import {
  BrowserRouter,
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorState, Loading } from './components/common/Feedback';
import Layout from './components/layout/Layout';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';
import JoinPage from './pages/JoinPage';
import WorkspacePage from './pages/WorkspacePage';
import SettingsPage from './pages/SettingsPage';
import LandingPage from './pages/LandingPage';
import './styles.css';
import { ThemeProvider, useTheme } from './context/ThemeContext';

export function ProtectedRoute() {
  const { user, loading, error, retry } = useAuth();
  const location = useLocation();
  if (loading) return <Loading label="Checking your session…" />;
  if (error) return <ErrorState message={error} retry={retry} />;
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location.pathname }} />;
}

function AppContent() {
  const { theme } = useTheme();
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<AuthPage key="login" mode="login" />} />
          <Route path="/register" element={<AuthPage key="register" mode="register" />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/workspaces/:id" element={<WorkspacePage />} />
              <Route path="/join/:token" element={<JoinPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
          </Route>
          <Route
            path="*"
            element={
              <div className="empty-state">
                <h1>404</h1>
                <p>This page doesn’t exist.</p>
                <Link className="button primary" to="/dashboard">
                  Go to workspaces
                </Link>
              </div>
            }
          />
        </Routes>
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: theme === 'light' ? '#ffffff' : '#20222b',
              color: theme === 'light' ? '#172236' : '#f4f4f5',
              border: `1px solid ${theme === 'light' ? '#dce3ed' : '#353743'}`,
            },
          }}
        />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}

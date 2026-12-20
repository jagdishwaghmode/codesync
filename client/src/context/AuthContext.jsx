import { createContext, useContext, useEffect, useState } from 'react';
import { api, errorMessage, getData } from '../services/api';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getData('/auth/me', { signal: controller.signal })
      .then(setUser)
      .catch((error) => {
        if (!controller.signal.aborted && error.response?.status !== 401)
          setError(errorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    const interceptor = api.interceptors.response.use(
      (response) => response,
      (error) => {
        if (
          error.response?.status === 401 &&
          !['/auth/login', '/auth/register'].includes(error.config?.url)
        )
          setUser(null);
        return Promise.reject(error);
      },
    );
    return () => {
      controller.abort();
      api.interceptors.response.eject(interceptor);
    };
  }, [attempt]);
  useEffect(() => {
    const changed = (event) => {
      if (event.key === 'codesync:session') {
        setLoading(true);
        setAttempt((value) => value + 1);
      }
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  async function signIn(mode, input) {
    const result = await api.post(`/auth/${mode}`, input);
    setError('');
    setUser(result.data.data);
    localStorage.setItem('codesync:session', String(Date.now()));
  }
  async function logout() {
    try {
      await api.post('/auth/logout', {});
    } catch (error) {
      if (error.response?.status !== 401) throw error;
    }
    setUser(null);
    localStorage.setItem('codesync:session', String(Date.now()));
  }
  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        retry: () => {
          setError('');
          setLoading(true);
          setAttempt((value) => value + 1);
        },
        signIn,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

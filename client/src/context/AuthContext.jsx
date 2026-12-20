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
  async function signIn(mode, input) {
    const result = await api.post(`/auth/${mode}`, input);
    setError('');
    setUser(result.data.data);
  }
  async function logout() {
    try {
      await api.post('/auth/logout', {});
    } catch (error) {
      if (error.response?.status !== 401) throw error;
    }
    setUser(null);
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

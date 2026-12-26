import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({
    loading: true,
    initialized: true,
    authenticated: false,
    user: null,
    provider: null,
    error: null,
  });

  const refreshAuth = useCallback(async () => {
    try {
      const data = await apiFetch('/auth/status');
      setState({
        loading: false,
        initialized: data.initialized,
        authenticated: data.authenticated,
        user: data.user || null,
        provider: data.provider || null,
        error: null,
      });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Unable to reach LOK INDUSTRIES backend.',
      }));
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const setup = useCallback(async (payload) => {
    const data = await apiFetch('/auth/setup', { method: 'POST', body: payload });
    setState({
      loading: false,
      initialized: true,
      authenticated: true,
      user: data.user,
      provider: data.provider,
      error: null,
    });
    return data;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await apiFetch('/auth/register', { method: 'POST', body: payload });
    setState({
      loading: false,
      initialized: true,
      authenticated: true,
      user: data.user,
      provider: data.provider,
      error: null,
    });
    return data;
  }, []);

  const login = useCallback(async (payload) => {
    const data = await apiFetch('/auth/login', { method: 'POST', body: payload });
    setState({
      loading: false,
      initialized: true,
      authenticated: true,
      user: data.user,
      provider: data.provider,
      error: null,
    });
    return data;
  }, []);

  const logout = useCallback(async () => {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    setState({
      loading: false,
      initialized: true,
      authenticated: false,
      user: null,
      provider: null,
      error: null,
    });
  }, []);

  const syncSessionData = useCallback((data) => {
    setState((prev) => ({
      ...prev,
      user: data.user || prev.user,
      provider: data.provider || prev.provider,
    }));
  }, []);

  return (
    <AuthContext.Provider value={{ ...state, refreshAuth, setup, register, login, logout, syncSessionData }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

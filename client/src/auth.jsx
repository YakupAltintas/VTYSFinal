import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api } from './api.js';
import { Spinner } from './ui.jsx';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined: yükleniyor, null: giriş yok

  useEffect(() => {
    api.get('/auth/me').then((r) => setUser(r.data.user || null)).catch(() => setUser(null));
  }, []);

  const login = useCallback(async (email, password) => {
    const r = await api.post('/auth/login', { email, password });
    setUser(r.data.user);
    return r.data.user;
  }, []);
  const register = useCallback(async (data) => {
    const r = await api.post('/auth/register', data);
    setUser(r.data.user);
    return r.data.user;
  }, []);
  const loginGoogle = useCallback(async (credential) => {
    const r = await api.post('/auth/google', { credential });
    setUser(r.data.user);
    return { user: r.data.user, created: r.data.created };
  }, []);
  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setUser(null);
  }, []);

  return <AuthCtx.Provider value={{ user, login, register, loginGoogle, logout }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);

/** Rol bazlı route koruması: giriş yoksa /giris'e, yetki yoksa ana sayfaya yönlendirir. */
export function Protected({ role, children }) {
  const { user } = useAuth();
  const loc = useLocation();
  if (user === undefined) return <div className="page-center"><Spinner /></div>;
  if (!user) return <Navigate to="/giris" replace state={{ from: loc.pathname + loc.search }} />;
  if (role && user.role !== role) return <Navigate to={user.role === 'admin' ? '/yonetim' : '/'} replace />;
  return children;
}

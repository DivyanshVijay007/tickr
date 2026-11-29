import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, TOKEN_KEY, USER_KEY } from '../api';

const AuthContext = createContext(null);

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY));
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(readStoredUser);

  const saveSession = useCallback(({ token: t, user: u }) => {
    localStorage.setItem(TOKEN_KEY, t);
    localStorage.setItem(USER_KEY, JSON.stringify(u));
    setToken(t);
    setUser(u);
  }, []);

  const updateUser = useCallback((u) => {
    localStorage.setItem(USER_KEY, JSON.stringify(u));
    setUser(u);
  }, []);

  const login = async (email, password) => saveSession((await api.post('/auth/login', { email, password })).data);
  const register = async (name, email, password) => saveSession((await api.post('/auth/register', { name, email, password })).data);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
  }, []);

  // Refresh the profile once on load (picks up changes from other devices)
  useEffect(() => {
    if (!token) return;
    api.get('/auth/me').then((res) => updateUser(res.data)).catch(() => {});
  }, [token, updateUser]);

  const currency = user?.currency || 'INR';

  return (
    <AuthContext.Provider value={{ token, user, currency, isAuthed: !!token, login, register, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

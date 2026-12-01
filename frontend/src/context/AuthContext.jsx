import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, TOKEN_KEY } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const checked = localStorage.getItem(TOKEN_KEY);
    if (!checked) { setReady(true); return; }
    api.get('/auth/me')
      .then((res) => setUser(res.data.user))
      // Only forget the token we checked: a newer login may have replaced it meanwhile.
      .catch(() => { if (localStorage.getItem(TOKEN_KEY) === checked) localStorage.removeItem(TOKEN_KEY); })
      .finally(() => setReady(true));
  }, []);

  const accept = useCallback((data) => {
    localStorage.setItem(TOKEN_KEY, data.token);
    setUser(data.user);
    return data.redirectTo;
  }, []);

  const login = useCallback(async (identifier, password) => accept((await api.post('/auth/login', { identifier, password })).data), [accept]);
  const signup = useCallback(async (body) => accept((await api.post('/auth/signup', body)).data), [accept]);
  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    // Ends the session on the server too; if that fails the cookie still expires on its own.
    api.post('/auth/logout').catch(() => {});
  }, []);

  // After a profile edit, so the header and greeting show the new name at once.
  const updateUser = useCallback((next) => setUser(next), []);

  const value = useMemo(() => ({ user, ready, login, signup, logout, updateUser, acceptSession: accept }), [user, ready, login, signup, logout, updateUser, accept]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);

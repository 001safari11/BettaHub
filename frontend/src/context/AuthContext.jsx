import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, TOKEN_KEY } from '../lib/api.js';
import { facebookAccessToken } from '../lib/facebookSdk.js';

// Set when the customer clicks Log out, so Facebook never signs them straight back in; cleared at their next login.
const FB_AUTO_OFF_KEY = 'bettahub.facebookAutoOff';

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
    localStorage.removeItem(FB_AUTO_OFF_KEY);
    localStorage.setItem(TOKEN_KEY, data.token);
    setUser(data.user);
    return data.redirectTo;
  }, []);

  const login = useCallback(async (identifier, password) => accept((await api.post('/auth/login', { identifier, password })).data), [accept]);
  const signup = useCallback(async (body) => accept((await api.post('/auth/signup', body)).data), [accept]);
  // Returning customers: if this browser's Facebook user already approved BettaHub, sign them in without a click.
  // Skipped when Facebook login isn't set up, after Log out, and in the admin area (staff use their password).
  useEffect(() => {
    if (!ready || user || localStorage.getItem(FB_AUTO_OFF_KEY) || window.location.pathname.startsWith('/admin')) return undefined;
    let live = true;
    api.get('/auth/providers')
      .then(({ data }) => data.facebookAppId && facebookAccessToken(data.facebookAppId))
      .then((accessToken) => accessToken && live && api.post('/auth/facebook/token', { accessToken }))
      // A login made meanwhile (by hand, in this or another tab) wins.
      .then((res) => { if (res && live && !localStorage.getItem(TOKEN_KEY)) accept(res.data); })
      .catch(() => {}); // blocked SDK, no email, staff account: the customer just logs in as usual
    return () => { live = false; };
  }, [ready, user, accept]);

  const logout = useCallback(() => {
    localStorage.setItem(FB_AUTO_OFF_KEY, '1');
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

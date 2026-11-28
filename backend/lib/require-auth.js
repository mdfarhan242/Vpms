import { authSupabase, createUserAuthClient } from './supabase.js';
import { HttpError } from './http-error.js';
import { clearSessionCookies, getSessionTokens, setSessionCookies } from './session.js';

export async function getAuthenticatedUser(req, res) {
  const { accessToken, refreshToken } = getSessionTokens(req);

  if (accessToken) {
    const { data, error } = await authSupabase.auth.getUser(accessToken);
    if (!error && data.user) return data.user;
  }

  if (refreshToken) {
    const userAuth = createUserAuthClient();
    const { data, error } = await userAuth.auth.refreshSession({ refresh_token: refreshToken });
    if (!error && data.user && data.session) {
      setSessionCookies(res, data.session);
      return data.user;
    }
  }

  clearSessionCookies(res);
  throw new HttpError(401, 'Please log in to view this dashboard.');
}
const ACCESS_COOKIE = 'vpms_access_token';
const REFRESH_COOKIE = 'vpms_refresh_token';

function cookieOptions(maxAge) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    ...(maxAge ? { maxAge } : {})
  };
}

export function getSessionTokens(req) {
  const cookies = new Map(
    (req.headers.cookie || '')
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const separator = part.indexOf('=');
        return separator === -1
          ? [part, '']
          : [part.slice(0, separator), decodeURIComponent(part.slice(separator + 1))];
      })
  );

  return {
    accessToken: cookies.get(ACCESS_COOKIE),
    refreshToken: cookies.get(REFRESH_COOKIE)
  };
}

export function setSessionCookies(res, session) {
  res.cookie(ACCESS_COOKIE, session.access_token, cookieOptions(session.expires_in * 1000));
  res.cookie(REFRESH_COOKIE, session.refresh_token, cookieOptions(30 * 24 * 60 * 60 * 1000));
}

export function clearSessionCookies(res) {
  res.clearCookie(ACCESS_COOKIE, cookieOptions());
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
}
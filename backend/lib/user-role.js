import { HttpError } from './http-error.js';

const ROLE_DESTINATIONS = Object.freeze({
  student: '/student-dashboard.html',
  company: '/company-dashboard.html',
  tpo: '/college-dashboard.html'
});

export function resolveUserRole(profileMatches) {
  const roles = Object.keys(ROLE_DESTINATIONS).filter((role) => profileMatches[role]);

  if (roles.length === 0) {
    throw new HttpError(403, 'This account does not have a registered VPMS profile.');
  }
  if (roles.length > 1) {
    throw new HttpError(409, 'This account has multiple role profiles. Contact your college administrator.');
  }

  const role = roles[0];
  return { role, redirectTo: ROLE_DESTINATIONS[role] };
}

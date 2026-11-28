import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../lib/http-error.js';
import { resolveUserRole } from '../lib/user-role.js';

test('resolves each profile type to its own dashboard', () => {
  assert.deepEqual(resolveUserRole({ student: true, company: false, tpo: false }), {
    role: 'student',
    redirectTo: '/student-dashboard.html'
  });
  assert.deepEqual(resolveUserRole({ student: false, company: true, tpo: false }), {
    role: 'company',
    redirectTo: '/company-dashboard.html'
  });
  assert.deepEqual(resolveUserRole({ student: false, company: false, tpo: true }), {
    role: 'tpo',
    redirectTo: '/college-dashboard.html'
  });
});

test('rejects accounts without a role or with conflicting role profiles', () => {
  assert.throws(() => resolveUserRole({ student: false, company: false, tpo: false }), {
    name: 'HttpError',
    status: 403
  });
  assert.throws(() => resolveUserRole({ student: true, company: true, tpo: false }), {
    name: 'HttpError',
    status: 409
  });
});

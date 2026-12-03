import { Router } from 'express';
import { adminSupabase, createUserAuthClient } from '../lib/supabase.js';
import { asyncHandler, HttpError } from '../lib/http-error.js';
import { emailAddress } from '../lib/validation.js';
import { resolveUserRole } from '../lib/user-role.js';
import { clearSessionCookies, setSessionCookies } from '../lib/session.js';
import { getAuthenticatedUser } from '../lib/require-auth.js';

const router = Router();

router.post('/logout', (_req, res) => {
  clearSessionCookies(res);
  res.status(204).end();
});

router.get('/me', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const [studentResult, companyResult, tpoResult] = await Promise.all([
    adminSupabase
      .from('student_profiles')
      .select('id, college_id, name, usn, last_semester_cgpa, tenth_percentage, previous_qualification, previous_score_type, previous_score')
      .eq('auth_user_id', user.id)
      .maybeSingle(),
    adminSupabase
      .from('company_profiles')
      .select('id, name, hr_name, website, contact_number')
      .eq('auth_user_id', user.id)
      .maybeSingle(),
    adminSupabase
      .from('colleges')
      .select('id, name, college_code, tpo_name, principal_name, contact_number, website')
      .eq('tpo_user_id', user.id)
      .maybeSingle()
  ]);

  for (const result of [studentResult, companyResult, tpoResult]) {
    if (result.error) throw result.error;
  }

  const { role, redirectTo } = resolveUserRole({
    student: Boolean(studentResult.data),
    company: Boolean(companyResult.data),
    tpo: Boolean(tpoResult.data)
  });

  let collegeResult = { data: null, error: null };
  if (role === 'tpo') {
    collegeResult = { data: tpoResult.data, error: null };
  } else if (role === 'student') {
    collegeResult = await adminSupabase
      .from('colleges')
      .select('id, name, college_code')
      .eq('id', studentResult.data.college_id)
      .maybeSingle();
  }

  if (collegeResult.error) throw collegeResult.error;
  if (role !== 'company' && !collegeResult.data) {
    throw new HttpError(403, 'Your account is not linked to a registered college.');
  }

  const college = collegeResult.data
    ? {
        id: collegeResult.data.id,
        name: collegeResult.data.name,
        collegeCode: collegeResult.data.college_code
      }
    : null;
  const account = role === 'student'
    ? {
        name: studentResult.data.name,
        email: user.email,
        usn: studentResult.data.usn,
        lastSemesterCgpa: studentResult.data.last_semester_cgpa,
        tenthPercentage: studentResult.data.tenth_percentage,
        previousQualification: studentResult.data.previous_qualification,
        previousScoreType: studentResult.data.previous_score_type,
        previousScore: studentResult.data.previous_score
      }
    : role === 'company'
      ? {
          name: companyResult.data.name,
          hrName: companyResult.data.hr_name,
          email: user.email,
          website: companyResult.data.website,
          contactNumber: companyResult.data.contact_number
        }
      : {
          collegeName: collegeResult.data.name,
          collegeCode: collegeResult.data.college_code,
          tpoName: collegeResult.data.tpo_name,
          principalName: collegeResult.data.principal_name,
          email: user.email,
          contactNumber: collegeResult.data.contact_number,
          website: collegeResult.data.website
        };

  res.json({ role, redirectTo, college, account });
}));

router.post('/login', asyncHandler(async (req, res) => {
  const email = emailAddress(req.body?.email);
  const password = req.body?.password;
  if (typeof password !== 'string' || password.length === 0 || password.length > 128) {
    throw new HttpError(400, 'Enter your password.');
  }

  const userAuth = createUserAuthClient();
  const { data, error } = await userAuth.auth.signInWithPassword({ email, password });
  if (error) {
    console.warn('Supabase login failed:', {
      code: error.code || 'unknown',
      status: error.status || 'unknown'
    });
    if (error.code === 'email_not_confirmed') {
      throw new HttpError(403, 'Confirm your email address before logging in.');
    }
    throw new HttpError(401, 'Email or password is incorrect.');
  }

  if (!data.user?.id || !data.session?.access_token || !data.session.refresh_token) {
    throw new HttpError(401, 'A verified login session could not be created.');
  }

  const userId = data.user.id;
  const [studentResult, companyResult, tpoResult] = await Promise.all([
    adminSupabase.from('student_profiles').select('id').eq('auth_user_id', userId).maybeSingle(),
    adminSupabase.from('company_profiles').select('id').eq('auth_user_id', userId).maybeSingle(),
    adminSupabase.from('colleges').select('id').eq('tpo_user_id', userId).maybeSingle()
  ]);

  for (const result of [studentResult, companyResult, tpoResult]) {
    if (result.error) throw result.error;
  }

  const destination = resolveUserRole({
    student: Boolean(studentResult.data),
    company: Boolean(companyResult.data),
    tpo: Boolean(tpoResult.data)
  });

  setSessionCookies(res, data.session);

  res.json({
    message: 'Login successful.',
    role: destination.role,
    redirectTo: destination.redirectTo
  });
}));

export default router;
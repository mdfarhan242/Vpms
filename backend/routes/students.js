import { Router } from 'express';
import { adminSupabase } from '../lib/supabase.js';
import { asyncHandler, HttpError } from '../lib/http-error.js';
import { createAuthUserAndProfile, insertProfile, throwIfUniqueConflict } from '../lib/signup.js';
import { getAuthenticatedUser } from '../lib/require-auth.js';
import {
  emailAddress,
  passwordPair,
  positiveInteger,
  requiredText,
  scoreNumber
} from '../lib/validation.js';

const router = Router();

async function studentProfileForUser(authUserId) {
  const { data: student, error } = await adminSupabase
    .from('student_profiles')
    .select('id, college_id')
    .eq('auth_user_id', authUserId)
    .maybeSingle();

  if (error) throw error;
  if (!student) throw new HttpError(403, 'This account is not registered as a student.');
  return student;
}

router.get('/opportunities', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const student = await studentProfileForUser(user.id);
  const { data: companies, error: companiesError } = await adminSupabase
    .from('company_profiles')
    .select('id, name')
    .eq('college_id', student.college_id);

  if (companiesError) throw companiesError;
  if (!companies.length) {
    res.json({ opportunities: [] });
    return;
  }

  const companyIds = companies.map((company) => company.id);
  const today = new Date().toISOString().slice(0, 10);
  const [opportunityResult, applicationResult] = await Promise.all([
    adminSupabase
      .from('applications')
      .select('id, company_id, position_name, eligibility_year, number_of_positions, description, required_skills, location, employment_type, compensation, application_deadline')
      .in('company_id', companyIds)
      .eq('status', 'active')
      .gte('application_deadline', today)
      .order('application_deadline', { ascending: true }),
    adminSupabase
      .from('placement_applications')
      .select('opportunity_id, status')
      .eq('student_id', student.id)
  ]);

  for (const result of [opportunityResult, applicationResult]) {
    if (result.error) throw result.error;
  }

  const companyNames = new Map(companies.map((company) => [company.id, company.name]));
  const applications = new Map(
    applicationResult.data.map((application) => [application.opportunity_id, application.status])
  );
  res.json({
    opportunities: opportunityResult.data.map((opportunity) => ({
      ...opportunity,
      company_name: companyNames.get(opportunity.company_id),
      application_status: applications.get(opportunity.id) || null
    }))
  });
}));

router.get('/applications', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const student = await studentProfileForUser(user.id);
  const { data: applications, error: applicationsError } = await adminSupabase
    .from('placement_applications')
    .select('id, opportunity_id, status, created_at, updated_at')
    .eq('student_id', student.id)
    .order('created_at', { ascending: false });

  if (applicationsError) throw applicationsError;
  if (!applications.length) {
    res.json({ applications: [] });
    return;
  }

  const opportunityIds = applications.map((application) => application.opportunity_id);
  const { data: opportunities, error: opportunitiesError } = await adminSupabase
    .from('applications')
    .select('id, company_id, position_name, eligibility_year, location, employment_type, application_deadline')
    .in('id', opportunityIds);

  if (opportunitiesError) throw opportunitiesError;
  const companyIds = [...new Set(opportunities.map((opportunity) => opportunity.company_id))];
  const { data: companies, error: companiesError } = companyIds.length
    ? await adminSupabase.from('company_profiles').select('id, name').in('id', companyIds)
    : { data: [], error: null };

  if (companiesError) throw companiesError;

  const opportunitiesById = new Map(opportunities.map((opportunity) => [opportunity.id, opportunity]));
  const companyNames = new Map(companies.map((company) => [company.id, company.name]));
  res.json({
    applications: applications
      .map((application) => {
        const opportunity = opportunitiesById.get(application.opportunity_id);
        if (!opportunity) return null;
        return {
          ...application,
          opportunity,
          company_name: companyNames.get(opportunity.company_id)
        };
      })
      .filter(Boolean)
  });
}));

router.post('/opportunities/:id/apply', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const student = await studentProfileForUser(user.id);
  const opportunityId = positiveInteger(req.params.id, 'Opportunity ID');
  const { data: opportunity, error: opportunityError } = await adminSupabase
    .from('applications')
    .select('id, company_id, status, application_deadline')
    .eq('id', opportunityId)
    .maybeSingle();

  if (opportunityError) throw opportunityError;
  if (!opportunity) throw new HttpError(404, 'Placement opportunity not found.');
  if (
    opportunity.status !== 'active'
    || opportunity.application_deadline < new Date().toISOString().slice(0, 10)
  ) {
    throw new HttpError(409, 'This placement opportunity is no longer accepting applications.');
  }

  const { data: company, error: companyError } = await adminSupabase
    .from('company_profiles')
    .select('college_id')
    .eq('id', opportunity.company_id)
    .maybeSingle();

  if (companyError) throw companyError;
  if (!company || company.college_id !== student.college_id) {
    throw new HttpError(403, 'You can only apply to opportunities from your college.');
  }

  const { data: application, error: applicationError } = await adminSupabase
    .from('placement_applications')
    .insert({
      opportunity_id: opportunity.id,
      student_id: student.id,
      status: 'applied'
    })
    .select('id, opportunity_id, status, created_at')
    .single();

  if (applicationError?.code === '23505') {
    throw new HttpError(409, 'You have already applied to this placement.');
  }
  if (applicationError) throw applicationError;
  res.status(201).json({ application });
}));

router.post('/signup', asyncHandler(async (req, res) => {
  const name = requiredText(req.body?.name, 'Name', 100);
  const email = emailAddress(req.body?.email);
  const password = passwordPair(req.body?.password, req.body?.confirmPassword);
  const usn = requiredText(req.body?.usn, 'USN', 20).toUpperCase();
  const collegeId = positiveInteger(req.body?.collegeId, 'College');
  const lastSemesterCgpa = scoreNumber(req.body?.lastSemesterCgpa, 'Last semester CGPA', 10);
  const tenthPercentage = scoreNumber(req.body?.tenthPercentage, '10th percentage', 100);
  const previousQualification = req.body?.previousQualification;
  const previousScoreType = req.body?.previousScoreType;

  if (!['12th', 'diploma'].includes(previousQualification)) {
    throw new HttpError(400, 'Choose 12th or Diploma as your qualification.');
  }
  if (!['percentage', 'cgpa'].includes(previousScoreType)) {
    throw new HttpError(400, 'Choose Percentage or CGPA as the score type.');
  }

  const previousScore = scoreNumber(
    req.body?.previousScore,
    'Previous score',
    previousScoreType === 'cgpa' ? 10 : 100
  );

  const { data: college, error: collegeError } = await adminSupabase
    .from('colleges')
    .select('id')
    .eq('id', collegeId)
    .maybeSingle();

  if (collegeError) throw collegeError;
  if (!college) throw new HttpError(400, 'Choose a college from the registered colleges list.');

  let result;
  try {
    result = await createAuthUserAndProfile({
      email,
      password,
      saveProfile: (userId) => insertProfile('student_profiles', {
        auth_user_id: userId,
        college_id: collegeId,
        name,
        usn,
        last_semester_cgpa: lastSemesterCgpa,
        tenth_percentage: tenthPercentage,
        previous_qualification: previousQualification,
        previous_score_type: previousScoreType,
        previous_score: previousScore
      })
    });
  } catch (error) {
    throwIfUniqueConflict(error, 'A student with this USN is already registered at this college.');
  }

  res.status(result.status).json({ message: result.message });
}));

export default router;

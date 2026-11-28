import { Router } from 'express';
import { adminSupabase } from '../lib/supabase.js';
import { asyncHandler, HttpError } from '../lib/http-error.js';
import { createAuthUserAndProfile, insertProfile, throwIfUniqueConflict } from '../lib/signup.js';
import {
  contactNumber,
  emailAddress,
  passwordPair,
  requiredText,
  websiteUrl
} from '../lib/validation.js';
import { getAuthenticatedUser } from '../lib/require-auth.js';

const router = Router();

router.get('/dashboard', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const { data: college, error: collegeError } = await adminSupabase
    .from('colleges')
    .select('id, name, college_code, website, tpo_name, principal_name, contact_number')
    .eq('tpo_user_id', user.id)
    .maybeSingle();

  if (collegeError) throw collegeError;
  if (!college) throw new HttpError(403, 'This account is not registered as a college TPO.');

  const [studentCount, studentList, companyCount, companyList, companyIdsResult] = await Promise.all([
    adminSupabase
      .from('student_profiles')
      .select('id', { count: 'exact', head: true })
      .eq('college_id', college.id),
    adminSupabase
      .from('student_profiles')
      .select('id, name, usn, last_semester_cgpa, created_at')
      .eq('college_id', college.id)
      .order('created_at', { ascending: false })
      .limit(10),
    adminSupabase
      .from('company_profiles')
      .select('id', { count: 'exact', head: true })
      .eq('college_id', college.id),
    adminSupabase
      .from('company_profiles')
      .select('id, name, hr_name, website, contact_number, created_at')
      .eq('college_id', college.id)
      .order('created_at', { ascending: false })
      .limit(10),
    adminSupabase
      .from('company_profiles')
      .select('id, name')
      .eq('college_id', college.id)
  ]);

  for (const result of [studentCount, studentList, companyCount, companyList, companyIdsResult]) {
    if (result.error) throw result.error;
  }

  const companyIds = companyIdsResult.data.map((company) => company.id);
  const opportunitiesResult = companyIds.length
    ? await adminSupabase
      .from('applications')
      .select('id, company_id, position_name, eligibility_year, number_of_positions, employment_type, location, compensation, application_deadline, status')
      .in('company_id', companyIds)
      .order('application_deadline', { ascending: true })
    : { data: [], error: null };
  if (opportunitiesResult.error) throw opportunitiesResult.error;

  const opportunityIds = opportunitiesResult.data.map((opportunity) => opportunity.id);
  const placementApplicationsResult = opportunityIds.length
    ? await adminSupabase
      .from('placement_applications')
      .select('opportunity_id, status, offer_letter_status')
      .in('opportunity_id', opportunityIds)
    : { data: [], error: null };
  if (placementApplicationsResult.error) throw placementApplicationsResult.error;

  const placementApplications = placementApplicationsResult.data;
  const companyNames = new Map(companyIdsResult.data.map((company) => [company.id, company.name]));
  const applicationCounts = new Map(opportunityIds.map((opportunityId) => [
    opportunityId,
    { total: 0, applied: 0, shortlisted: 0, selected: 0, rejected: 0 }
  ]));
  for (const application of placementApplications) {
    const counts = applicationCounts.get(application.opportunity_id);
    if (!counts) continue;
    counts.total += 1;
    counts[application.status] += 1;
  }
  const drives = opportunitiesResult.data.map((opportunity) => {
    const companyName = companyNames.get(opportunity.company_id);
    if (!companyName) throw new Error('A placement drive company profile could not be found.');
    return {
      id: opportunity.id,
      companyName,
      positionName: opportunity.position_name,
      eligibilityYear: opportunity.eligibility_year,
      numberOfPositions: opportunity.number_of_positions,
      employmentType: opportunity.employment_type,
      location: opportunity.location,
      compensation: opportunity.compensation,
      applicationDeadline: opportunity.application_deadline,
      status: opportunity.status,
      applicants: applicationCounts.get(opportunity.id)
    };
  });
  const reports = {
    applications: placementApplications.length,
    applied: placementApplications.filter((application) => application.status === 'applied').length,
    shortlisted: placementApplications.filter((application) => application.status === 'shortlisted').length,
    selected: placementApplications.filter((application) => application.status === 'selected').length,
    rejected: placementApplications.filter((application) => application.status === 'rejected').length,
    offersSent: placementApplications.filter((application) => application.offer_letter_status === 'sent').length
  };
  const today = new Date().toISOString().slice(0, 10);
  const activeDrives = opportunitiesResult.data.filter(
    (opportunity) => opportunity.status === 'active' && opportunity.application_deadline >= today
  ).length;

  res.json({
    college: {
      id: college.id,
      name: college.name,
      collegeCode: college.college_code,
      website: college.website,
      tpoName: college.tpo_name,
      principalName: college.principal_name,
      contactNumber: college.contact_number,
      email: user.email
    },
    counts: {
      students: studentCount.count || 0,
      companies: companyCount.count || 0,
      activeDrives,
      placementOffers: reports.offersSent
    },
    reports,
    drives,
    students: studentList.data,
    companies: companyList.data
  });
}));

router.post('/signup', asyncHandler(async (req, res) => {
  const collegeName = requiredText(req.body?.collegeName, 'College name', 160);
  const collegeCode = requiredText(req.body?.collegeId, 'College ID', 20).toUpperCase();
  if (!/^[A-Z0-9_-]{2,20}$/.test(collegeCode)) {
    throw new HttpError(400, 'College ID must contain 2 to 20 letters, numbers, hyphens, or underscores.');
  }

  const email = emailAddress(req.body?.email);
  const password = passwordPair(req.body?.password, req.body?.confirmPassword);
  const tpoName = requiredText(req.body?.tpoName, 'TPO name', 100);
  const principalName = requiredText(req.body?.principalName, 'Principal name', 100);
  const phone = contactNumber(req.body?.contactNumber);
  const website = websiteUrl(req.body?.website, 'College website');

  let result;
  try {
    result = await createAuthUserAndProfile({
      email,
      password,
      saveProfile: (userId) => insertProfile('colleges', {
        tpo_user_id: userId,
        college_code: collegeCode,
        name: collegeName,
        tpo_name: tpoName,
        principal_name: principalName,
        contact_number: phone,
        website
      })
    });
  } catch (error) {
    throwIfUniqueConflict(error, 'That College ID is already registered.');
  }

  res.status(result.status).json({
    message: result.message,
    ...(result.profile ? { college: { id: result.profile.id, collegeCode } } : {})
  });
}));

export default router;

import { Router } from 'express';
import { adminSupabase } from '../lib/supabase.js';
import { asyncHandler, HttpError } from '../lib/http-error.js';
import { createAuthUserAndProfile, throwIfUniqueConflict } from '../lib/signup.js';
import { getAuthenticatedUser } from '../lib/require-auth.js';
import { sendOfferLetterEmail } from '../lib/offer-letter-email.js';
import {
  candidateReviewStatusValue,
  assertCandidateCanBeReviewed,
  placementOpportunityInput,
  placementStatusValue
} from '../lib/placement-validation.js';
import {
  contactNumber,
  emailAddress,
  passwordPair,
  positiveInteger,
  requiredText,
  websiteUrl
} from '../lib/validation.js';

const router = Router();

function offerLetterFailureMessage(error) {
  const message = error?.message || '';
  if (message.startsWith('SMTP settings are incomplete: ')) {
    const missingSettings = message.slice('SMTP settings are incomplete: '.length).replace(/\.$/, '');
    return `Offer letter not sent. Configure ${missingSettings} in backend/.env, then restart the backend.`;
  }
  if (message === 'SMTP_PORT must be a valid TCP port.') {
    return 'Offer letter not sent. Set SMTP_PORT to a valid port in backend/.env and restart the backend.';
  }
  if (message === 'SMTP_SECURE must be true or false.') {
    return 'Offer letter not sent. Set SMTP_SECURE to true or false in backend/.env and restart the backend.';
  }
  if (error?.code === 'EAUTH') {
    return 'Offer letter not sent. SMTP authentication failed; verify SMTP_USER and SMTP_PASSWORD.';
  }
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET'].includes(error?.code)) {
    return 'Offer letter not sent. Check SMTP_HOST, SMTP_PORT, and SMTP_SECURE.';
  }
  return 'Offer letter not sent. Check the backend logs for SMTP or PDF-generation errors.';
}

async function companyProfileForUser(authUserId) {
  const { data: company, error } = await adminSupabase
    .from('company_profiles')
    .select('id')
    .eq('auth_user_id', authUserId)
    .maybeSingle();

  if (error) throw error;
  if (!company) throw new HttpError(403, 'This account is not registered as a company.');
  return company;
}

async function companyOpportunityForUser(companyId, opportunityId) {
  const { data: opportunity, error } = await adminSupabase
    .from('applications')
    .select('id')
    .eq('id', opportunityId)
    .eq('company_id', companyId)
    .maybeSingle();

  if (error) throw error;
  if (!opportunity) throw new HttpError(404, 'Placement opportunity not found.');
  return opportunity;
}

async function applicantsWithStudentDetails(applications) {
  if (!applications.length) return [];

  const studentIds = [...new Set(applications.map((application) => application.student_id))];
  const { data: students, error: studentsError } = await adminSupabase
    .from('student_profiles')
    .select('id, auth_user_id, name, usn, last_semester_cgpa, tenth_percentage, previous_qualification, previous_score_type, previous_score')
    .in('id', studentIds);

  if (studentsError) throw studentsError;
  const studentsById = new Map(students.map((student) => [student.id, student]));
  return Promise.all(applications.map(async (application) => {
    const student = studentsById.get(application.student_id);
    if (!student) throw new Error('An applicant profile could not be found.');
    const { data, error } = await adminSupabase.auth.admin.getUserById(student.auth_user_id);
    if (error) throw error;
    if (!data.user) throw new Error('An applicant authentication record could not be found.');
    return {
      ...application,
      student: {
        name: student.name,
        usn: student.usn,
        email: data.user.email,
        last_semester_cgpa: student.last_semester_cgpa,
        tenth_percentage: student.tenth_percentage,
        previous_qualification: student.previous_qualification,
        previous_score_type: student.previous_score_type,
        previous_score: student.previous_score
      }
    };
  }));
}

async function sendOfferLetterForApplication(companyId, opportunityId, applicationId) {
  const { data: opportunity, error: opportunityError } = await adminSupabase
    .from('applications')
    .select('id, position_name, location, compensation')
    .eq('id', opportunityId)
    .eq('company_id', companyId)
    .maybeSingle();

  if (opportunityError) throw opportunityError;
  if (!opportunity) throw new HttpError(404, 'Placement opportunity not found.');

  const { data: application, error: applicationError } = await adminSupabase
    .from('placement_applications')
    .select('id, student_id, opportunity_id, status, offer_letter_status, offer_letter_sent_at, created_at, updated_at')
    .eq('id', applicationId)
    .eq('opportunity_id', opportunityId)
    .maybeSingle();

  if (applicationError) throw applicationError;
  if (!application) throw new HttpError(404, 'Applicant was not found for this placement.');
  if (application.status !== 'selected') {
    throw new HttpError(409, 'Only selected applicants can receive an offer letter.');
  }
  if (application.offer_letter_status === 'sent') {
    return { application, message: 'Offer letter was already sent.' };
  }
  if (application.offer_letter_status === 'sending') {
    throw new HttpError(409, 'The offer letter is already being sent.');
  }

  const [studentResult, companyResult] = await Promise.all([
    adminSupabase
      .from('student_profiles')
      .select('auth_user_id, name, usn')
      .eq('id', application.student_id)
      .maybeSingle(),
    adminSupabase
      .from('company_profiles')
      .select('auth_user_id, name')
      .eq('id', companyId)
      .maybeSingle()
  ]);

  for (const result of [studentResult, companyResult]) {
    if (result.error) throw result.error;
  }
  if (!studentResult.data || !companyResult.data) {
    throw new Error('Offer-letter recipient or company profile could not be found.');
  }

  const [studentAuthResult, companyAuthResult] = await Promise.all([
    adminSupabase.auth.admin.getUserById(studentResult.data.auth_user_id),
    adminSupabase.auth.admin.getUserById(companyResult.data.auth_user_id)
  ]);

  for (const result of [studentAuthResult, companyAuthResult]) {
    if (result.error) throw result.error;
  }
  if (!studentAuthResult.data.user?.email) {
    throw new Error('The selected student does not have a registered email address.');
  }

  const { data: claim, error: claimError } = await adminSupabase
    .from('placement_applications')
    .update({ offer_letter_status: 'sending', updated_at: new Date().toISOString() })
    .eq('id', applicationId)
    .eq('opportunity_id', opportunityId)
    .eq('status', 'selected')
    .in('offer_letter_status', ['not_sent', 'failed'])
    .select('id')
    .maybeSingle();

  if (claimError) throw claimError;
  if (!claim) throw new HttpError(409, 'Offer-letter status changed. Refresh and try again.');

  let sendError;
  try {
    await sendOfferLetterEmail({
      to: studentAuthResult.data.user.email,
      replyTo: companyAuthResult.data.user?.email,
      candidateName: studentResult.data.name,
      studentUsn: studentResult.data.usn,
      companyName: companyResult.data.name,
      positionName: opportunity.position_name,
      location: opportunity.location,
      compensation: opportunity.compensation
    });
  } catch (error) {
    sendError = error;
  }

  const now = new Date().toISOString();
  const { data: updatedApplication, error: updateError } = await adminSupabase
    .from('placement_applications')
    .update({
      offer_letter_status: sendError ? 'failed' : 'sent',
      offer_letter_sent_at: sendError ? null : now,
      updated_at: now
    })
    .eq('id', applicationId)
    .eq('opportunity_id', opportunityId)
    .select('id, student_id, opportunity_id, status, offer_letter_status, offer_letter_sent_at, created_at, updated_at')
    .single();

  if (updateError) throw updateError;
  if (sendError) {
    console.warn('Offer-letter email failed:', sendError.code || sendError.name || 'unknown error');
    return {
      application: updatedApplication,
      message: offerLetterFailureMessage(sendError)
    };
  }
  return { application: updatedApplication, message: 'Selected and offer letter sent.' };
}

router.get('/candidate-activity', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const company = await companyProfileForUser(user.id);
  const { data: opportunities, error: opportunitiesError } = await adminSupabase
    .from('applications')
    .select('id, position_name')
    .eq('company_id', company.id);

  if (opportunitiesError) throw opportunitiesError;
  if (!opportunities.length) {
    res.json({ candidates: [] });
    return;
  }

  const opportunityIds = opportunities.map((opportunity) => opportunity.id);
  const { data: applications, error: applicationsError } = await adminSupabase
    .from('placement_applications')
    .select('id, opportunity_id, student_id, status, offer_letter_status, offer_letter_sent_at, created_at, updated_at')
    .in('opportunity_id', opportunityIds)
    .in('status', ['selected', 'rejected'])
    .order('updated_at', { ascending: false });

  if (applicationsError) throw applicationsError;
  const applicants = await applicantsWithStudentDetails(applications);
  const opportunitiesById = new Map(opportunities.map((opportunity) => [opportunity.id, opportunity]));
  res.json({
    candidates: applicants.map((applicant) => ({
      ...applicant,
      position_name: opportunitiesById.get(applicant.opportunity_id)?.position_name
    }))
  });
}));

router.get('/opportunities', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const company = await companyProfileForUser(user.id);
  const { data, error } = await adminSupabase
    .from('applications')
    .select('id, position_name, eligibility_year, number_of_positions, description, required_skills, location, employment_type, compensation, application_deadline, status, created_at')
    .eq('company_id', company.id)
    .order('created_at', { ascending: false });

  if (error) throw error;
  const opportunityIds = data.map((opportunity) => opportunity.id);
  const applicationResult = opportunityIds.length
    ? await adminSupabase
      .from('placement_applications')
      .select('opportunity_id')
      .in('opportunity_id', opportunityIds)
    : { data: [], error: null };

  if (applicationResult.error) throw applicationResult.error;
  res.json({
    opportunities: data,
    applicationsReceived: applicationResult.data.length
  });
}));

router.get('/opportunities/:id/applicants', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const company = await companyProfileForUser(user.id);
  const opportunityId = positiveInteger(req.params.id, 'Placement ID');
  await companyOpportunityForUser(company.id, opportunityId);
  const { data: applications, error: applicationsError } = await adminSupabase
    .from('placement_applications')
    .select('id, student_id, status, offer_letter_status, offer_letter_sent_at, created_at, updated_at')
    .eq('opportunity_id', opportunityId)
    .order('created_at', { ascending: false });

  if (applicationsError) throw applicationsError;
  if (!applications.length) {
    res.json({ applicants: [] });
    return;
  }

  const applicants = await applicantsWithStudentDetails(applications);
  res.json({ applicants });
}));

router.post('/opportunities', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const company = await companyProfileForUser(user.id);
  const opportunity = placementOpportunityInput(req.body);
  const { data, error } = await adminSupabase
    .from('applications')
    .insert({ ...opportunity, company_id: company.id })
    .select('id, position_name, eligibility_year, number_of_positions, description, required_skills, location, employment_type, compensation, application_deadline, status, created_at')
    .single();

  if (error) throw error;
  res.status(201).json({ opportunity });
}));

router.patch('/opportunities/:id/applicants/:applicationId/status', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const company = await companyProfileForUser(user.id);
  const opportunityId = positiveInteger(req.params.id, 'Placement ID');
  const applicationId = positiveInteger(req.params.applicationId, 'Application ID');
  const status = candidateReviewStatusValue(req.body?.status);
  await companyOpportunityForUser(company.id, opportunityId);
  const { data: currentApplication, error: currentApplicationError } = await adminSupabase
    .from('placement_applications')
    .select('id, status')
    .eq('id', applicationId)
    .eq('opportunity_id', opportunityId)
    .maybeSingle();

  if (currentApplicationError) throw currentApplicationError;
  if (!currentApplication) throw new HttpError(404, 'Applicant was not found for this placement.');
  assertCandidateCanBeReviewed(currentApplication.status);

  const { data, error } = await adminSupabase
    .from('placement_applications')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', applicationId)
    .eq('opportunity_id', opportunityId)
    .neq('status', 'selected')
    .select('id, status, offer_letter_status, offer_letter_sent_at, updated_at')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new HttpError(409, 'Applicant status changed. Refresh and try again.');
  if (status !== 'selected') {
    res.json({ application: data });
    return;
  }

  const offerLetter = await sendOfferLetterForApplication(company.id, opportunityId, applicationId);
  res.json(offerLetter);
}));

router.post('/opportunities/:id/applicants/:applicationId/offer-letter', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const company = await companyProfileForUser(user.id);
  const opportunityId = positiveInteger(req.params.id, 'Placement ID');
  const applicationId = positiveInteger(req.params.applicationId, 'Application ID');
  const result = await sendOfferLetterForApplication(company.id, opportunityId, applicationId);
  res.json(result);
}));

router.patch('/opportunities/:id/status', asyncHandler(async (req, res) => {
  const user = await getAuthenticatedUser(req, res);
  const company = await companyProfileForUser(user.id);
  const opportunityId = positiveInteger(req.params.id, 'Placement ID');
  const status = placementStatusValue(req.body?.status);
  const { data, error } = await adminSupabase
    .from('applications')
    .update({ status })
    .eq('id', opportunityId)
    .eq('company_id', company.id)
    .select('id, status')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new HttpError(404, 'Placement opportunity not found.');
  res.json({ opportunity: data });
}));

router.post('/signup', asyncHandler(async (req, res) => {
  const name = requiredText(req.body?.companyName, 'Company name', 120);
  const hrName = requiredText(req.body?.hrName, 'HR contact name', 100);
  const email = emailAddress(req.body?.email);
  const password = passwordPair(req.body?.password, req.body?.confirmPassword);
  const website = websiteUrl(req.body?.website, 'Company website');
  const phone = contactNumber(req.body?.phone);
  const collegeId = positiveInteger(req.body?.collegeId, 'College');

  const { data: college, error: collegeError } = await adminSupabase
    .from('colleges')
    .select('id')
    .eq('id', collegeId)
    .maybeSingle();

  if (collegeError) throw collegeError;
  if (!college) throw new HttpError(400, 'Choose a registered college.');

  const result = await createAuthUserAndProfile({
    email,
    password,
    saveProfile: async (userId) => {
      const { data, error } = await adminSupabase
        .from('company_profiles')
        .insert({
          auth_user_id: userId,
          college_id: collegeId,
          name,
          hr_name: hrName,
          website,
          contact_number: phone
        })
        .select('id')
        .single();

      if (error) throw error;
      return data;
    }
  }).catch((error) => {
    throwIfUniqueConflict(error, 'This company account could not be registered with those details.');
  });

  res.status(result.status).json({ message: result.message });
}));

export default router;

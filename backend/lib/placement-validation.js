import { HttpError } from './http-error.js';
import { positiveInteger, requiredText } from './validation.js';

const ELIGIBILITY_YEARS = new Set([
  'all_years',
  'final_year',
  'year_1',
  'year_2',
  'year_3',
  'year_4'
]);
const EMPLOYMENT_TYPES = new Set(['full_time', 'internship', 'contract']);
const STATUSES = new Set(['active', 'closed']);
const CANDIDATE_REVIEW_STATUSES = new Set(['shortlisted', 'selected', 'rejected']);

function enumValue(value, label, allowedValues) {
  if (typeof value !== 'string' || !allowedValues.has(value)) {
    throw new HttpError(400, `Choose a valid ${label.toLowerCase()}.`);
  }
  return value;
}

function optionalText(value, label, maxLength) {
  if (value === undefined || value === null || value === '') return null;
  return requiredText(value, label, maxLength);
}

function deadlineDate(value) {
  const date = requiredText(value, 'Application deadline', 10);
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  const today = new Date().toISOString().slice(0, 10);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || Number.isNaN(parsedDate.getTime())
    || parsedDate.toISOString().slice(0, 10) !== date
    || date < today
  ) {
    throw new HttpError(400, 'Application deadline must be a valid date today or later.');
  }

  return date;
}

export function placementOpportunityInput(body) {
  return {
    college_id: positiveInteger(body?.collegeId, 'College'),
    position_name: requiredText(body?.positionName, 'Position name', 120),
    eligibility_year: enumValue(body?.eligibilityYear, 'Eligibility year', ELIGIBILITY_YEARS),
    number_of_positions: positiveInteger(body?.numberOfPositions, 'Number of positions'),
    description: requiredText(body?.description, 'Job description', 5000),
    required_skills: optionalText(body?.requiredSkills, 'Required skills', 2000),
    location: requiredText(body?.location, 'Location', 160),
    employment_type: enumValue(body?.employmentType, 'Employment type', EMPLOYMENT_TYPES),
    compensation: optionalText(body?.compensation, 'Compensation', 120),
    application_deadline: deadlineDate(body?.applicationDeadline)
  };
}

export function placementStatusValue(value) {
  return enumValue(value, 'Status', STATUSES);
}

export function candidateReviewStatusValue(value) {
  return enumValue(value, 'Candidate status', CANDIDATE_REVIEW_STATUSES);
}

export function assertCandidateCanBeReviewed(status) {
  if (status === 'selected') {
    throw new HttpError(409, 'A selected applicant cannot be changed to another status.');
  }
}

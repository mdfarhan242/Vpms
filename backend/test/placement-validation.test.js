import test from 'node:test';
import assert from 'node:assert/strict';
import {
  placementOpportunityInput,
  placementStatusValue,
  candidateReviewStatusValue,
  assertCandidateCanBeReviewed
} from '../lib/placement-validation.js';
import { HttpError } from '../lib/http-error.js';

function validOpportunity() {
  return {
    collegeId: '7',
    positionName: 'Software Engineer',
    eligibilityYear: 'final_year',
    numberOfPositions: '5',
    description: 'Build and maintain web applications.',
    requiredSkills: 'JavaScript, SQL',
    location: 'Bengaluru',
    employmentType: 'full_time',
    compensation: '8 LPA',
    applicationDeadline: new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  };
}

test('validates and maps placement form fields for storage', () => {
  const input = validOpportunity();
  assert.deepEqual(placementOpportunityInput(input), {
    college_id: 7,
    position_name: 'Software Engineer',
    eligibility_year: 'final_year',
    number_of_positions: 5,
    description: 'Build and maintain web applications.',
    required_skills: 'JavaScript, SQL',
    location: 'Bengaluru',
    employment_type: 'full_time',
    compensation: '8 LPA',
    application_deadline: input.applicationDeadline
  });
});

test('rejects invalid eligibility, position counts, and past deadlines', () => {
  assert.throws(() => placementOpportunityInput({
    ...validOpportunity(),
    collegeId: undefined
  }), HttpError);
  assert.throws(() => placementOpportunityInput({
    ...validOpportunity(),
    collegeId: '0'
  }), HttpError);
  assert.throws(() => placementOpportunityInput({
    ...validOpportunity(),
    eligibilityYear: 'anyone'
  }), HttpError);
  assert.throws(() => placementOpportunityInput({
    ...validOpportunity(),
    numberOfPositions: '0'
  }), HttpError);
  assert.throws(() => placementOpportunityInput({
    ...validOpportunity(),
    applicationDeadline: '2020-01-01'
  }), HttpError);
});

test('accepts only active or closed placement statuses', () => {
  assert.equal(placementStatusValue('active'), 'active');
  assert.equal(placementStatusValue('closed'), 'closed');
  assert.throws(() => placementStatusValue('pending'), HttpError);
});

test('accepts only company review statuses for applicants', () => {
  assert.equal(candidateReviewStatusValue('shortlisted'), 'shortlisted');
  assert.equal(candidateReviewStatusValue('selected'), 'selected');
  assert.equal(candidateReviewStatusValue('rejected'), 'rejected');
  assert.throws(() => candidateReviewStatusValue('applied'), HttpError);
});

test('selected applicants cannot be moved to another status', () => {
  assert.equal(assertCandidateCanBeReviewed('shortlisted'), undefined);
  assert.throws(
    () => assertCandidateCanBeReviewed('selected'),
    { name: 'HttpError', status: 409 }
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { sendOfferLetterEmail } from '../lib/offer-letter-email.js';

test('offer-letter sending fails explicitly until SMTP settings are configured', async () => {
  const keys = [
    'SMTP_HOST',
    'SMTP_USER',
    'SMTP_PASSWORD',
    'SMTP_FROM'
  ];
  const previousValues = new Map(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];

  try {
    await assert.rejects(
      sendOfferLetterEmail({
        to: 'student@example.edu',
        candidateName: 'Test Student',
        studentUsn: '1AB23CS001',
        companyName: 'Test Company',
        positionName: 'Software Engineer',
        location: 'Remote'
      }),
      /SMTP settings are incomplete: SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM/
    );
  } finally {
    for (const [key, value] of previousValues) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

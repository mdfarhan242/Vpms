import test from 'node:test';
import assert from 'node:assert/strict';
import { generateOfferLetterPdf, renderOfferLetterHtml } from '../lib/offer-letter-pdf.js';

const details = {
  candidateName: 'Asha <Rao>',
  studentUsn: '1AB23CS001',
  studentEmail: 'asha@example.edu',
  companyName: 'Example & Co.',
  positionName: 'Software Engineer',
  location: 'Bengaluru',
  compensation: '₹8 LPA'
};

test('offer-letter HTML includes company and student details with HTML escaping', async () => {
  const html = await renderOfferLetterHtml(details);

  assert.match(html, /Example &amp; Co\./);
  assert.match(html, /Asha &lt;Rao&gt;/);
  assert.match(html, /1AB23CS001/);
  assert.match(html, /asha@example\.edu/);
  assert.match(html, /Software Engineer/);
  assert.doesNotMatch(html, /Asha <Rao>/);
});

test('offer letter is generated as a PDF', async () => {
  const pdf = await generateOfferLetterPdf(details);

  assert.ok(pdf.subarray(0, 5).equals(Buffer.from('%PDF-')));
  assert.ok(pdf.length > 1000);
});

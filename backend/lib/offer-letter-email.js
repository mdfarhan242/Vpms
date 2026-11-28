import nodemailer from 'nodemailer';
import { generateOfferLetterPdf } from './offer-letter-pdf.js';

export async function sendOfferLetterEmail({
  to,
  replyTo,
  candidateName,
  studentUsn,
  companyName,
  positionName,
  location,
  compensation
}) {
  const host = process.env.SMTP_HOST?.trim();
  const username = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASSWORD;
  const from = process.env.SMTP_FROM?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secureSetting = (process.env.SMTP_SECURE || 'false').toLowerCase();

  const missingSettings = [
    ['SMTP_HOST', host],
    ['SMTP_USER', username],
    ['SMTP_PASSWORD', password],
    ['SMTP_FROM', from]
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missingSettings.length) {
    throw new Error(`SMTP settings are incomplete: ${missingSettings.join(', ')}.`);
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be a valid TCP port.');
  }
  if (!['true', 'false'].includes(secureSetting)) {
    throw new Error('SMTP_SECURE must be true or false.');
  }

  const pdf = await generateOfferLetterPdf({
    candidateName,
    studentUsn,
    studentEmail: to,
    companyName,
    positionName,
    location,
    compensation
  });
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: secureSetting === 'true',
    auth: { user: username, pass: password }
  });
  const compensationLine = compensation
    ? `Compensation: ${compensation}`
    : 'Compensation details will be shared by the company.';

  await transporter.sendMail({
    from,
    to,
    ...(replyTo ? { replyTo } : {}),
    subject: `Offer letter - ${positionName} at ${companyName}`,
    text: [
      `Hello ${candidateName},`,
      '',
      `Congratulations. You have been selected for the ${positionName} position at ${companyName}.`,
      `USN: ${studentUsn}`,
      `Location: ${location || 'To be confirmed by the company.'}`,
      compensationLine,
      '',
      'Please find your offer letter attached. Reply to this email if you have questions.',
      '',
      'Regards,',
      companyName
    ].join('\n'),
    attachments: [{
      filename: 'Offer Letter.pdf',
      content: pdf,
      contentType: 'application/pdf'
    }]
  });
}

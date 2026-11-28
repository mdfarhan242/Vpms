import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const templatePath = path.join(backendRoot, 'templates', 'offer-letter.html');

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export async function renderOfferLetterHtml({
  candidateName,
  studentUsn,
  studentEmail,
  companyName,
  positionName,
  location,
  compensation
}) {
  const template = await readFile(templatePath, 'utf8');
  const offerDate = new Intl.DateTimeFormat('en', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(new Date());
  const values = {
    COMPANY_NAME: companyName,
    OFFER_DATE: offerDate,
    STUDENT_NAME: candidateName,
    STUDENT_USN: studentUsn,
    STUDENT_EMAIL: studentEmail,
    POSITION_NAME: positionName,
    LOCATION: location,
    COMPENSATION: compensation || 'To be confirmed by the company.'
  };

  return template.replace(/\{\{([A-Z_]+)\}\}/g, (placeholder, key) => {
    if (!Object.hasOwn(values, key)) {
      throw new Error(`Unknown offer-letter placeholder: ${placeholder}`);
    }
    return escapeHtml(values[key]);
  });
}

export async function generateOfferLetterPdf(details) {
  const html = await renderOfferLetterHtml(details);
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    return Buffer.from(await page.pdf({ format: 'A4', printBackground: true }));
  } finally {
    await browser.close();
  }
}

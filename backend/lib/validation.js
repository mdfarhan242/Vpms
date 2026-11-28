import { HttpError } from './http-error.js';

export function requiredText(value, label, maxLength) {
  if (typeof value !== 'string') {
    throw new HttpError(400, `${label} is required.`);
  }

  const text = value.trim();
  if (!text) {
    throw new HttpError(400, `${label} is required.`);
  }
  if (text.length > maxLength) {
    throw new HttpError(400, `${label} must be ${maxLength} characters or fewer.`);
  }

  return text;
}

export function emailAddress(value) {
  const email = requiredText(value, 'Email address', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  return email;
}

export function passwordPair(passwordValue, confirmationValue) {
  if (typeof passwordValue !== 'string' || passwordValue.length < 8 || passwordValue.length > 128) {
    throw new HttpError(400, 'Password must be between 8 and 128 characters.');
  }
  if (passwordValue !== confirmationValue) {
    throw new HttpError(400, 'Passwords do not match.');
  }
  return passwordValue;
}

export function websiteUrl(value, label = 'Website') {
  const website = requiredText(value, label, 2048);
  let parsedUrl;
  try {
    parsedUrl = new URL(website);
  } catch {
    throw new HttpError(400, `Enter a valid ${label.toLowerCase()} URL.`);
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new HttpError(400, `${label} must start with http:// or https://.`);
  }
  return parsedUrl.toString();
}

export function contactNumber(value) {
  const phone = requiredText(value, 'Contact number', 30);
  const digitCount = phone.replace(/\D/g, '').length;
  if (!/^[+()\d\s.-]+$/.test(phone) || digitCount < 7 || digitCount > 15) {
    throw new HttpError(400, 'Enter a valid contact number.');
  }
  return phone;
}

export function positiveInteger(value, label) {
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string' || !/^[1-9]\d*$/.test(text)) {
    throw new HttpError(400, `${label} must be a positive whole number.`);
  }

  const number = Number(text);
  if (!Number.isSafeInteger(number)) {
    throw new HttpError(400, `${label} is outside the supported range.`);
  }
  return number;
}

export function scoreNumber(value, label, maximum) {
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(text)) {
    throw new HttpError(400, `${label} must be a number with up to two decimal places.`);
  }

  const number = Number(text);
  if (!Number.isFinite(number) || number < 0 || number > maximum) {
    throw new HttpError(400, `${label} must be between 0 and ${maximum}.`);
  }
  return number;
}


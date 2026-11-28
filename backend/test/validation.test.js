import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emailAddress,
  passwordPair,
  positiveInteger,
  scoreNumber
} from '../lib/validation.js';
import { HttpError } from '../lib/http-error.js';

test('email addresses are trimmed and normalized', () => {
  assert.equal(emailAddress('  STUDENT@example.edu  '), 'student@example.edu');
});

test('password confirmation must match and meet the minimum length', () => {
  assert.equal(passwordPair('strong-pass-1', 'strong-pass-1'), 'strong-pass-1');
  assert.throws(() => passwordPair('short', 'short'), HttpError);
  assert.throws(() => passwordPair('strong-pass-1', 'different-pass'), HttpError);
});

test('college IDs must be positive whole numbers', () => {
  assert.equal(positiveInteger('12', 'College'), 12);
  assert.throws(() => positiveInteger('0', 'College'), HttpError);
  assert.throws(() => positiveInteger('1.5', 'College'), HttpError);
});

test('score values respect their selected scale', () => {
  assert.equal(scoreNumber('8.75', 'CGPA', 10), 8.75);
  assert.equal(scoreNumber('92.5', 'Percentage', 100), 92.5);
  assert.throws(() => scoreNumber('10.01', 'CGPA', 10), HttpError);
  assert.throws(() => scoreNumber('101', 'Percentage', 100), HttpError);
});


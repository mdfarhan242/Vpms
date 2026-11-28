import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import collegesRouter from './routes/colleges.js';
import companiesRouter from './routes/companies.js';
import studentsRouter from './routes/students.js';
import tposRouter from './routes/tpos.js';
import authRouter from './routes/auth.js';
import { HttpError } from './lib/http-error.js';

const app = express();
const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const publicDirectory = path.resolve(currentDirectory, '..', 'public');
const port = Number(process.env.PORT || 3000);

app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: false, limit: '16kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});
app.use('/api/auth', authRouter);
app.use('/api/colleges', collegesRouter);
app.use('/api/tpos', tposRouter);
app.use('/api/students', studentsRouter);
app.use('/api/companies', companiesRouter);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use(express.static(publicDirectory));

app.use((error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const isExpectedError = error instanceof HttpError;
  const isClientError = Number.isInteger(error?.status) && error.status >= 400 && error.status < 500;
  const status = isExpectedError
    ? error.status
    : error?.code === '23505'
      ? 409
      : isClientError
        ? error.status
        : 500;
  if (status >= 500) {
    console.error('API request failed:', error?.code || error?.name || 'unknown error');
  }

  res.status(status).json({
    error: isExpectedError
      ? error.message
      : status === 409
        ? 'A record with those details already exists.'
        : status === 400
          ? 'Request body must contain valid JSON.'
        : 'An unexpected server error occurred.'
  });
});

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port number.');
}

app.listen(port, () => {
  console.log(`VPMS server listening on port ${port}`);
});
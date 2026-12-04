import { environment } from '../config/environment.js';

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const status = Number.isInteger(err.status) ? err.status : 500;
  const message = status === 500 && environment.nodeEnv === 'production'
    ? 'Internal server error.'
    : err.message;

  return res.status(status).json({ error: { message } });
}
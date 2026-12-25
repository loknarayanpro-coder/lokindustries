import { logger } from '../utils/logger.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
}

export function errorHandler(err, req, res, _next) {
  logger.error('Unhandled API error', {
    method: req.method,
    path: req.path,
    message: err.message,
  });

  if (res.headersSent) {
    return res.end();
  }

  const status = err.statusCode || err.status || 500;
  res.status(status).json({
    error: status >= 500 ? 'Internal server error.' : err.message,
  });
}

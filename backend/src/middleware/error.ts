import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } });
};

function send(res: Parameters<ErrorRequestHandler>[2], status: number, code: string, message: string, fields?: unknown) {
  res.status(status).json({ error: { code, message, ...(fields ? { fields } : {}) } });
}

// Every error ends up here, so the response format is always the same.
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join('.') || '_';
      fields[key] ??= issue.message;
    }
    return send(res, 400, 'VALIDATION_ERROR', 'Some fields are invalid.', fields);
  }
  if (err instanceof AppError) return send(res, err.status, err.code, err.message, err.fields);
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'The file is too large (maximum 5 MB).' : 'Upload failed.';
    return send(res, err.code === 'LIMIT_FILE_SIZE' ? 413 : 400, 'UPLOAD_ERROR', message);
  }
  // PostgreSQL error codes: https://www.postgresql.org/docs/16/errcodes-appendix.html
  const pgCode = (err as { code?: string }).code;
  if (pgCode === '23505') return send(res, 409, 'CONFLICT', 'That value already exists (for example a duplicate slug).');
  if (pgCode === '23503') return send(res, 409, 'CONFLICT', 'This item is still in use or refers to something that does not exist.');
  if (pgCode === '23514') return send(res, 400, 'CONSTRAINT_VIOLATION', 'The data breaks a rule of the database.');
  if ((err as { type?: string }).type === 'entity.parse.failed') return send(res, 400, 'BAD_JSON', 'The request body is not valid JSON.');
  if ((err as { type?: string }).type === 'entity.too.large') return send(res, 413, 'TOO_LARGE', 'The request is too large.');

  logger.error({ err, path: req.path }, 'Unhandled error');
  return send(res, 500, 'INTERNAL_ERROR', 'Something went wrong on our side.');
};

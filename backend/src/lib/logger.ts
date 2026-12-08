import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.NODE_ENV === 'production' ? 'info' : 'debug',
  // Never write secrets into logs.
  redact: ['req.headers.cookie', 'req.headers.authorization', 'password', 'currentPassword', 'newPassword'],
});

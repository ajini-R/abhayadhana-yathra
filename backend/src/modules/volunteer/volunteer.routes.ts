import { Router } from 'express';

/**
 * Everything under /api/volunteer that needs an approved volunteer.
 * Empty on purpose for now: the volunteer pages arrive in Step 5 of the roadmap.
 * The sign-in routes live in /api/volunteer/auth (see app.ts).
 */
export const volunteerRouter = Router();

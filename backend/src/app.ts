import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { requireAdmin, requireApprovedVolunteer, requireFinance } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { auditAdminRouter } from './modules/audit/audit.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { animalsConfig, articlesConfig, plansConfig, projectsConfig } from './modules/content/content.config.js';
import { createContentRouters } from './modules/content/content.routes.js';
import {
  donationsAdminRouter,
  donorPhotoPublicRouter,
  donorsAdminRouter,
  donorsPublicRouter,
} from './modules/donors/donors.routes.js';
import {
  categoriesRouter,
  expensesRouter,
  financeMeRouter,
  financeOptionsRouter,
  financeProjectsRouter,
  incomeRouter,
} from './modules/finance/finance.routes.js';
import { financeReportsRouter } from './modules/finance/finance.reports.js';
import { notificationsRouter } from './modules/realtime/notifications.routes.js';
import { assistantRouter } from './modules/assistant/assistant.routes.js';
import { feedbackAdminRouter, feedbackSubmitRouter, testimonialsRouter } from './modules/feedback/feedback.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import {
  projectExtrasPublicRouter,
  projectMembersAdminRouter,
  volunteerPhotoPublicRouter,
  volunteerProjectsRouter,
} from './modules/projectTeam/projectTeam.routes.js';
import { impactAdminRouter, impactPublicRouter } from './modules/impact/impact.routes.js';
import { galleryRouter, mediaAdminRouter } from './modules/media/media.routes.js';
import { uploadRoot } from './modules/media/storage.js';
import { settingsAdminRouter, settingsPublicRouter } from './modules/settings/settings.routes.js';
import { volunteerRegisterRouter, volunteerSelfRouter, volunteersAdminRouter } from './modules/volunteer/volunteer.routes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Behind Nginx / Cloudflare the real visitor address arrives in a header. Trust it only when told to.
  if (env.TRUST_PROXY > 0) app.set('trust proxy', env.TRUST_PROXY);

  app.use(pinoHttp({ logger, autoLogging: env.NODE_ENV !== 'test' }));
  // Security headers. Images may be loaded by the website from another address.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // Only our own website may call the API from a browser.
  app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Uploaded photos (development). In production these come from S3 and CloudFront.
  app.use('/uploads', express.static(uploadRoot, { maxAge: '7d', index: false, dotfiles: 'deny' }));

  const projects = createContentRouters(projectsConfig);
  const plans = createContentRouters(plansConfig);
  const articles = createContentRouters(articlesConfig);
  const animals = createContentRouters(animalsConfig);

  // ---------- Public API ----------
  const api = Router();
  api.use('/health', healthRouter);
  api.use('/projects', projectExtrasPublicRouter); // /:slug/team and /:slug/updates
  api.use('/projects', projects.publicRouter);
  api.use('/volunteer-photos', volunteerPhotoPublicRouter); // only with the volunteer's consent
  api.use('/plans', plans.publicRouter);
  api.use('/articles', articles.publicRouter);
  api.use('/animals', animals.publicRouter);
  api.use('/impact', impactPublicRouter);
  api.use('/gallery', galleryRouter);
  api.use('/testimonials', testimonialsRouter);
  api.use('/settings', settingsPublicRouter);
  api.use('/feedback', feedbackSubmitRouter);
  api.use('/donors', donorsPublicRouter); // only donors who agreed to be shown
  api.use('/donor-photos', donorPhotoPublicRouter); // only with the donor's consent
  api.use('/assistant', assistantRouter); // Step 11: AI assistant (public data only, nothing saved)

  // ---------- Admin API (login required, except /auth) ----------
  const admin = Router();
  admin.use('/auth', createAuthRouter('admin'));
  admin.use(requireAdmin);
  admin.use('/projects', projectMembersAdminRouter); // before the generic router: /member-requests, /:id/members
  admin.use('/projects', projects.adminRouter);
  admin.use('/plans', plans.adminRouter);
  admin.use('/articles', articles.adminRouter);
  admin.use('/animals', animals.adminRouter);
  admin.use('/impact', impactAdminRouter);
  admin.use('/media', mediaAdminRouter);
  admin.use('/feedback', feedbackAdminRouter);
  admin.use('/settings', settingsAdminRouter);
  admin.use('/audit-logs', auditAdminRouter);
  admin.use('/volunteers', volunteersAdminRouter);
  admin.use('/donors', donorsAdminRouter);
  admin.use('/donations', donationsAdminRouter); // recorded by the admin; the site takes no payments
  api.use('/admin', admin);

  // ---------- Volunteer API (approved volunteers only, except /auth and /register) ----------
  const volunteer = Router();
  volunteer.use('/auth', createAuthRouter('volunteer'));
  volunteer.use('/register', volunteerRegisterRouter); // public: anyone may apply
  volunteer.use(requireApprovedVolunteer);
  volunteer.use('/projects', volunteerProjectsRouter);
  volunteer.use('/', volunteerSelfRouter);
  api.use('/volunteer', volunteer);

  // ---------- Finance API (admin + the Treasurer; never public) ----------
  const finance = Router();
  finance.use(requireFinance);
  finance.use('/me', financeMeRouter);
  finance.use('/options', financeOptionsRouter);
  finance.use('/categories', categoriesRouter);
  finance.use('/expenses', expensesRouter);
  finance.use('/income', incomeRouter);
  finance.use('/donations', donationsAdminRouter); // the same donation routes the admin uses
  finance.use('/projects', financeProjectsRouter);
  finance.use('/', financeReportsRouter); // /summary and /reports/*
  api.use('/finance', finance);

  // ---------- My notifications (any signed-in, approved person) ----------
  api.use('/notifications', notificationsRouter);

  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

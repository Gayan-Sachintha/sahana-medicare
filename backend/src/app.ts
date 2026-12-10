import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { prisma } from './db.js';
import { mlHealth } from './services/ml.js';
import { config } from './config.js';
import { authRouter } from './routes/auth.js';
import { publicRouter } from './routes/public.js';
import { patientRouter } from './routes/patient.js';
import { chatRouter } from './routes/chat.js';
import { staffRouter } from './routes/staff.js';
import { cashierRouter } from './routes/cashier.js';
import { doctorRouter } from './routes/doctor.js';
import { adminRouter } from './routes/admin.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  // every request gets an id; it is returned in the X-Request-Id header and printed with errors
  app.use((req, res, next) => {
    const incoming = req.header('x-request-id');
    req.id = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
    res.setHeader('X-Request-Id', req.id);
    next();
  });
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } }));
  // tokens are sent in the Authorization header, never in cookies, so credentials are not needed
  app.use(cors({ origin: config.corsOrigins, credentials: false, maxAge: 600, exposedHeaders: ['X-Request-Id', 'RateLimit', 'RateLimit-Policy', 'Retry-After'] }));
  app.use(compression());
  app.use(express.json({ limit: '200kb' }));
  if (process.env.NODE_ENV !== 'test') {
    morgan.token('id', (req) => (req as express.Request).id);
    app.use(morgan(config.isProd ? ':id :remote-addr :method :url :status :res[content-length] - :response-time ms' : 'dev'));
  }
  // general limit per IP address (login, SMS codes and chat have stricter limits of their own)
  app.use('/api', rateLimit({ windowMs: 60_000, limit: Number(process.env.RATE_LIMIT_PER_MIN ?? 300), standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please wait a minute.' } }));

  app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
  // readiness: is the database reachable, is the ML service up
  app.get('/api/health/ready', async (_req, res) => {
    const db = await prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
    const ml = await mlHealth();
    res.status(db ? 200 : 503).json({ ok: db, database: db, mlService: ml.online });
  });
  app.use('/api/auth', authRouter);
  app.use('/api', publicRouter);
  app.use('/api/patient', patientRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/cashier', cashierRouter);
  app.use('/api/doctor', doctorRouter);
  app.use('/api/admin', adminRouter);

  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}

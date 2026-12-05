import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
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
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: config.appUrl.split(','), credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

  app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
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

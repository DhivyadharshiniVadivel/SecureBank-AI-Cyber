import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { env } from './config/env.js';
import { getDb } from './database/client.js';
import authRoutes from './routes/authRoutes.js';
import bankingRoutes from './routes/bankingRoutes.js';
import securityRoutes from './routes/securityRoutes.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: [env.frontendOrigin, 'http://127.0.0.1:5173'],
      credentials: true,
    })
  );

  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());

  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      message: { success: false, message: 'Rate limit exceeded. Please try again shortly.' },
    })
  );

  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      const db = await getDb();
      await db.query('SELECT 1 as ok');
      res.json({
        success: true,
        status: 'HEALTHY',
        dbDriver: db.getDriver(),
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        success: false,
        status: 'DEGRADED',
        message: 'Database connectivity check failed.',
      });
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/banking', bankingRoutes);
  app.use('/api/security', securityRoutes);

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ success: false, message: 'API endpoint not found.' });
  });

  // Serve built frontend in production / single-server deployment
  const frontendDist = path.resolve(process.cwd(), '../frontend/dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  // Global sanitized error handler — never leaks SQL queries or stack traces
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[ServerError]', err.message);
    res.status(500).json({
      success: false,
      message: 'An unexpected error occurred while processing your request safely.',
    });
  });

  return app;
}

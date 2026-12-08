import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { getDb } from './db/schema.js';
import { ensureDemoTrip, ensureSampleJourneys } from './db/seed.js';
import { StoreError } from './db/store.js';
import { tripsRouter } from './routes/trips.js';
import { routeRouter } from './routes/route.js';
import { expensesRouter } from './routes/expenses.js';
import { suggestionsRouter } from './routes/suggestions.js';

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Initialize SQLite & ensure pre-filled demo & sample journeys exist on startup
  const db = getDb();
  ensureDemoTrip(db, false);
  ensureSampleJourneys(db);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'tripsplit-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/trips', tripsRouter);
  app.use('/api/trips', routeRouter);
  app.use('/api/trips', expensesRouter);
  app.use('/api/suggestions', suggestionsRouter);

  // Serve built React frontend in production (or when dist/client exists)
  const clientDist = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof StoreError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    console.error('[TripSplit API Error]', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

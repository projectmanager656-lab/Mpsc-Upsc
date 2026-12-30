import { Router } from 'express';
import { getDatabaseState } from '../config/databaseState.js';

export function createHealthRouter(readState = getDatabaseState) {
  const router = Router();
  router.get('/health', (_req, res) => {
    const databaseState = readState();
    const connected = databaseState === 'connected';
    res.status(connected ? 200 : 503).json({
      ok: connected,
      service: 'aasha-sm-study-hub-api',
      database: databaseState,
    });
  });
  return router;
}

export default createHealthRouter();


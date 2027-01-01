import { Router } from 'express';
import { getFirebaseState } from '../config/firebase.js';

export function createHealthRouter(readState = () => (getFirebaseState() === 'configured' ? 'connected' : 'not_configured')) {
  const router = Router();
  router.get('/health', (_req, res) => {
    const firebaseState = readState();
    const ready = firebaseState === 'connected' || firebaseState === 'configured';
    res.status(ready ? 200 : 503).json({
      ok: ready,
      service: 'aasha-sm-study-hub-api',
      database: 'firestore',
      firebase: firebaseState === 'connected' ? 'configured' : firebaseState,
    });
  });

  router.get('/capabilities', (_req, res) => {
    const firebaseState = readState();
    const ready = firebaseState === 'connected' || firebaseState === 'configured';
    res.status(200).json({
      service: 'aasha-sm-study-hub-api',
      database: 'firestore',
      firebaseAdminConfigured: ready,
    });
  });

  return router;
}

export default createHealthRouter();

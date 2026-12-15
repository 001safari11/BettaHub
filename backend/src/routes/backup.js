import { Router } from 'express';
import { AppError } from '../errors.js';
import { dumpTables, toJson } from '../db/backup.js';
import { requireAuth, requireRole } from './auth.js';

/** Admin-only download of the whole database as one JSON file, so a backup never needs the database password. */
export function backupRouter(config, db) {
  const router = Router();
  router.get('/admin/backup', requireAuth(config), requireRole('admin'), async (_req, res) => {
    if (!db) throw new AppError(503, 'NO_DATABASE', 'There is no database to back up.');
    const createdAt = new Date().toISOString();
    const body = toJson({ createdAt, tables: await dumpTables(db) });
    res.set({
      'Cache-Control': 'no-store', // customer data: never kept by a browser or proxy cache
      'Content-Disposition': `attachment; filename="bettahub-backup-${createdAt.slice(0, 10)}.json"`,
    }).type('application/json').send(body);
  });
  return router;
}

import 'dotenv/config';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createMockStore } from './data/mockStore.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
  if (isProd) throw new Error('JWT_SECRET must be set to at least 32 characters in production.');
  jwtSecret = randomBytes(32).toString('hex');
  console.warn('[config] JWT_SECRET not set: using a random dev secret. Logins reset when the server restarts.');
}

const config = {
  jwtSecret,
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()),
};

const mockDir = path.resolve(here, process.env.MOCK_DIR ?? '../../mock');
const app = createApp({ store: createMockStore(mockDir), config });
const port = Number(process.env.PORT ?? 4000);

app.listen(port, () => console.log(`BettaHub API on http://localhost:${port} (data: mock files in ${mockDir})`));

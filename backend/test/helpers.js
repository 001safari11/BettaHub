import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { createMockStore } from '../src/data/mockStore.js';

export const MOCK_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../mock');

export function makeApp() {
  const store = createMockStore(MOCK_DIR);
  const config = { jwtSecret: 'test-secret-that-is-at-least-32-characters', corsOrigins: ['http://localhost:5173'] };
  return { app: createApp({ store, config }), store };
}

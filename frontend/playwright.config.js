import { defineConfig } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Require an explicitly selected local MongoDB; never inherit the app's URI or DB.
const mongoUri = process.env.E2E_MONGODB_URI;
if (!/^mongodb:\/\/127\.0\.0\.1:\d{1,5}$/.test(mongoUri || '')) {
  throw new Error('Set E2E_MONGODB_URI to a dedicated local MongoDB, e.g. mongodb://127.0.0.1:27017');
}
const database = `eqip_e2e_${randomUUID().replaceAll('-', '')}`;

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:14173', channel: 'chromium' },
  webServer: [
    {
      command: 'echo "Playwright-owned MongoDB: $MONGODB_DB" && python -m uvicorn app.main:app --host 127.0.0.1 --port 18000',
      cwd: fileURLToPath(new URL('../backend/', import.meta.url)),
      env: { MONGODB_URI: mongoUri, MONGODB_DB: database, SEED_ON_STARTUP: 'true' },
      url: 'http://127.0.0.1:18000/api/health',
      reuseExistingServer: false,
      stdout: 'pipe',
      timeout: 30000,
    },
    {
      command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 14173 --strictPort',
      env: { VITE_PROXY_TARGET: 'http://127.0.0.1:18000', VITE_API_BASE_URL: '' },
      url: 'http://127.0.0.1:14173',
      reuseExistingServer: false,
      timeout: 30000,
    },
  ],
});

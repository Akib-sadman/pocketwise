import { defineConfig, devices } from '@playwright/test'
import path from 'path'

const FRONTEND_PORT = 3055
const BACKEND_PORT = 5055

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${FRONTEND_PORT}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node backend/scripts/e2e-server.js',
      cwd: path.resolve(__dirname, '..'),
      port: BACKEND_PORT,
      reuseExistingServer: false,
      env: { PORT: String(BACKEND_PORT), E2E_FRONTEND_ORIGIN: `http://localhost:${FRONTEND_PORT}` },
      timeout: 30_000,
    },
    {
      command: `npm run build && npm run start -- -p ${FRONTEND_PORT}`,
      port: FRONTEND_PORT,
      reuseExistingServer: false,
      env: { NEXT_PUBLIC_API_URL: `http://localhost:${BACKEND_PORT}` },
      timeout: 120_000,
    },
  ],
})

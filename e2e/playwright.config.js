// Playwright for Outfall's Custom UI, rendered with the mock bridge (vite --mode mock).
// Started by e2e/run-e2e.py, which owns the dev server.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.js$/,
  timeout: 30000,
  workers: 4,
  reporter: [['list'], ['json', { outputFile: 'e2e/out/results.json' }]],
  use: {
    baseURL: process.env.OUTFALL_UI || 'http://localhost:5181',
    launchOptions: { args: ['--no-sandbox'] },
  },
});

import { defineConfig } from '@playwright/test';
import { BASE_PATH } from '@profile/shared/vite';

// PW_PORT lets several checkouts run their tests at the same time.
const PORT = Number(process.env.PW_PORT ?? 4317);
// vite.config.ts serves dist/ from the same path as the deployed site, so its asset URLs resolve.
// Tests open pages relative to it, such as './cv/'.
const url = `http://127.0.0.1:${PORT}${BASE_PATH}`;

export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // WebGL runs in software, so more workers would only compete for the CPU.
  workers: 2,
  // Long limits cost nothing when a test passes, and a busy runner may need them.
  timeout: 240_000,
  expect: { timeout: 60_000 },
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: url,
    browserName: 'chromium',
    trace: 'retain-on-failure',
    // Software rendering everywhere, so a laptop tests what a runner without a GPU tests.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: `npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url,
    reuseExistingServer: false,
  },
});

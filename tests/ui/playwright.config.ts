import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

// S25: the browser suite runs against the built app (pretest:ui runs `npm run build`),
// a real server in-process on a free port, the fixture question pack, reduced motion and
// the 1920x1080 TV viewport. Per-test viewport changes cover 1280x720 TV and 390x844 phones.
const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  testDir: here,
  testMatch: '**/*.ui.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixels: 50,
      threshold: 0.2,
      scale: 'css',
    },
  },
  use: {
    headless: true,
    viewport: { width: 1920, height: 1080 },
    reducedMotion: 'reduce',
    trace: 'off',
    video: 'off',
    screenshot: 'only-on-failure',
  },
  reporter: [['list']],
});

import { defineConfig } from '@playwright/test';

// The headless-shell build cannot create a WebGL context on this machine
// (WebGL evaluate hangs), so opt into the full chromium build with the new
// headless mode via channel: 'chromium'. The smoke test itself is untouched.
export default defineConfig({
  testDir: './tests',
  timeout: 30000,
  use: {
    channel: 'chromium',
  },
});

import { defineConfig } from 'vitest/config'

// environment: node, no jsdom. The 5 graded modules construct without a live DOM
// (FLOATING_TREE.md, the headless rule): makeCanvas() returns null when document is
// undefined, and createWorld({ headless:true }) returns a stub renderer.
// The browser-only smoke test runs separately under Playwright.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
})

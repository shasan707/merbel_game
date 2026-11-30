import { defineConfig } from 'vitest/config';

// Tests cover the pure game core in src/core, so they run in plain Node (no browser).
export default defineConfig({
  test: { include: ['tests/**/*.test.js'], environment: 'node' },
});

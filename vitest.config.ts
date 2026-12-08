import { defineConfig } from 'vitest/config';

// Kept separate from vite.config.ts, which sets `root: src/ui` for the Custom UI build.
export default defineConfig({
  // This sandbox has no /etc/hosts entry for `localhost`; bind explicitly to a literal IP.
  server: { host: '127.0.0.1' },
  test: {
    root: '.',
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    reporters: ['default'],
  },
});

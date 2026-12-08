import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Custom UI bundle for Forge. `base: './'` keeps asset URLs relative so the same
// build can be served by Forge's CDN or by the local demo harness.
export default defineConfig({
  root: 'src/ui',
  plugins: [react()],
  base: './',
  build: {
    outDir: '../../static/keystone/build',
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:4100' },
  },
});

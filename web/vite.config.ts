/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// ADR 0003: the build is embedded in the plugin DLL and served under
// `<server>/MetadataGrid/app/`, which may itself sit below a Jellyfin base URL.
// A relative base keeps every asset URL working wherever the app is mounted.
export default defineConfig({
  base: './',
  plugins: [preact()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Tabulator is one large chunk by design; raise the warning just past it.
    chunkSizeWarningLimit: 700,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
  },
});

import { defineConfig } from 'vitest/config';

// Integration tests write to a throwaway Jellyfin started by
// scripts/test-server/test-server.sh (ADR 0008). They run one file at a time
// because they share that server's state.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test-integration/**/*.int.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});

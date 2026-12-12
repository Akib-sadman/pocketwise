import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['backend/test/**/*.test.js'],
    setupFiles: ['backend/test/vitest.setup-globals.js'],
    testTimeout: 30000,
    hookTimeout: 60000,
    globals: false,
  },
})

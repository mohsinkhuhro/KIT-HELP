import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/backend/**/*.test.js'],
    testTimeout: 15000,
  },
})

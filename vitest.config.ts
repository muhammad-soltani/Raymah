import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Makes TEST_DATABASE_URL from .env available; integration tests skip without it.
if (existsSync('.env')) process.loadEnvFile('.env')

export default defineConfig({
  resolve: {
    alias: {
      '#shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Integration tests share one database; run files one at a time.
    fileParallelism: false,
  },
})

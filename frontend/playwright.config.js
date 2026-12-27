import { defineConfig } from '@playwright/test'
import { readFileSync, existsSync } from 'node:fs'

// Banco de teste isolado: usa DATABASE_URL quando definida (CI) ou deriva
// do backend/.env trocando o banco para *_test. Nunca o banco principal.
function testDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  const envPath = new URL('../backend/.env', import.meta.url)
  if (!existsSync(envPath)) return undefined
  const line = readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .find(entry => entry.startsWith('DATABASE_URL='))
  if (!line) return undefined
  const url = line.slice('DATABASE_URL='.length).trim().replace(/^"|"$/g, '')
  return /_test(\?|$)/.test(url) ? url : url.replace(/\/([^/?]+)(\?|$)/, '/$1_test$2')
}

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173'
  },
  webServer: [
    {
      command: 'npm --prefix ../backend run start',
      url: 'http://127.0.0.1:3001/api/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        PORT: '3001',
        DATABASE_URL: testDatabaseUrl()
      }
    },
    {
      command: 'npm run dev -- --port 5173 --strictPort',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        VITE_API_URL: 'http://localhost:3001/api'
      }
    }
  ]
})

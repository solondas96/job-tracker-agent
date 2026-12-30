import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: process.env.BASE_PATH ?? '/', // GitHub Pages serves the site from /job-tracker-agent/
  plugins: [react()],
  worker: { format: 'es' }, // the PDF reader's worker is a module
  test: { environment: 'jsdom', setupFiles: './src/test/setup.ts', include: ['src/**/*.test.{ts,tsx}'] },
})

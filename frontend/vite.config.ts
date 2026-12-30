import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** The built page may only load its own files and talk to GitHub, so nothing can send the key for the notes elsewhere. */
const RULES = "default-src 'self'; connect-src 'self' https://api.github.com; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'"
const rules: Plugin = {
  name: 'page-rules', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: RULES }, injectTo: 'head-prepend' }],
}

export default defineConfig({
  base: process.env.BASE_PATH ?? '/', // GitHub Pages serves the site from /job-tracker-agent/
  plugins: [react(), rules],
  worker: { format: 'es' }, // the PDF reader's worker is a module
  test: { environment: 'jsdom', setupFiles: './src/test/setup.ts', include: ['src/**/*.test.{ts,tsx}'] },
})

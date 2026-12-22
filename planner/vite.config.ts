import { defineConfig } from 'vite'

export default defineConfig({
  root: 'web',
  // Direcciones relativas: el servidor les pone delante el prefijo con el que se sirve (ver BASE en base.ts).
  base: './',
  build: { outDir: '../dist/web', emptyOutDir: true, chunkSizeWarningLimit: 900 },
  esbuild: { jsx: 'automatic' },
  server: { proxy: { '/api': 'http://127.0.0.1:4646' } },
})

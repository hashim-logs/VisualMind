import { cpSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'excalidraw-fonts',
      apply: 'build',
      writeBundle({ dir }) {
        cpSync('node_modules/@excalidraw/excalidraw/dist/prod/fonts', join(dir ?? 'dist', 'fonts'), { recursive: true })
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
})

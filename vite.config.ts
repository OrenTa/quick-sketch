import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Relative asset paths, so the same build works at a sub-path (GitHub Pages: /quick-sketch/) and in the desktop app.
  base: './',
  // Sketches live in this origin's IndexedDB, so the address must never change:
  // fail loudly if the port is taken instead of silently moving to another one.
  server: { port: 5173, strictPort: true },
  preview: { port: 5173, strictPort: true },
})

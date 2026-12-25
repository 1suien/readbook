import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Capacitor 以 file:// 或 https://localhost 加载 dist，所以 base 用相对路径。
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    chunkSizeWarningLimit: 4000,
  },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
})

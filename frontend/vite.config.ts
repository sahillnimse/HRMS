import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (
            id.includes('/react-dom/') ||
            id.includes('/react/') ||
            id.includes('/scheduler/') ||
            id.includes('/react-router') ||
            id.includes('/@remix-run/')
          ) {
            return 'react-vendor'
          }
          if (id.includes('/@tanstack/')) {
            return 'query-vendor'
          }
          if (id.includes('/@dnd-kit/')) {
            return 'dnd-vendor'
          }
          if (id.includes('/lucide-react/')) {
            return 'icons-vendor'
          }
          if (id.includes('/axios/')) {
            return 'http-vendor'
          }
          return undefined
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api/v1': 'http://localhost:8000',
    },
  },
})

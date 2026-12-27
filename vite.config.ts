import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  base: process.env.VITE_BASE_PATH ?? '/easyschool/',
  plugins: [react()],
  define: {
    __BUILD_MODE__: JSON.stringify(mode),
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    sourcemap: mode === 'development',
  },
}))

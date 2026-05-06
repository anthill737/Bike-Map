import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.VITE_DEV_SKIP_AUTH': JSON.stringify('false'),
  },
  test: {
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
})

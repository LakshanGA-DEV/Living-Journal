import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1200,
    rollupOptions: { output: { manualChunks: (id) => id.includes('node_modules/three') ? 'three' : id.includes('@supabase') ? 'supabase' : undefined } } },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
})

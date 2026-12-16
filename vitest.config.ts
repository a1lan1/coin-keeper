import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
export default defineConfig({
  plugins: [vue()],
  test: { environment: 'node', include: ['tests/**/*.spec.ts'] },
  resolve: {
    alias: {
      '@domain': fileURLToPath(new URL('./packages/domain/src', import.meta.url)),
      '@application': fileURLToPath(new URL('./packages/application/src', import.meta.url)),
      '@storage-web': fileURLToPath(new URL('./packages/storage-web/src', import.meta.url)),
      '@sync': fileURLToPath(new URL('./packages/sync/src', import.meta.url)),
    }
  }
})

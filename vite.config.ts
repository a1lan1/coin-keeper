import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  base: './',
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'pwa-192.png', 'pwa-512.png'],
      manifest: {
        name: 'Coin Keeper',
        short_name: 'Coin Keeper',
        description: 'Offline-first workspace for your money',
        theme_color: '#f7f8fc',
        background_color: '#f7f8fc',
        display: 'standalone',
        orientation: 'any',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        navigateFallback: 'index.html',
        runtimeCaching: []
      }
    })
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@domain': fileURLToPath(new URL('./packages/domain/src', import.meta.url)),
      '@application': fileURLToPath(new URL('./packages/application/src', import.meta.url)),
      '@storage-contracts': fileURLToPath(new URL('./packages/storage-contracts/src', import.meta.url)),
      '@storage-web': fileURLToPath(new URL('./packages/storage-web/src', import.meta.url))
    }
  },
  server: { port: 5173, strictPort: true }
})

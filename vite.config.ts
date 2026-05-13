import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react-dom')) return 'react-vendor';
          if (id.includes('node_modules/react/')) return 'react-vendor';
          if (id.includes('node_modules/react-markdown') || id.includes('node_modules/remark') || id.includes('node_modules/rehype') || id.includes('node_modules/mdast') || id.includes('node_modules/hast') || id.includes('node_modules/unified') || id.includes('node_modules/micromark') || id.includes('node_modules/vfile')) return 'markdown';
        },
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/raw\.githubusercontent\.com\/QuranHub/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mushaf-images',
              expiration: { maxEntries: 100, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: /^https:\/\/api\.quran\.com\/api\/v4/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'quran-api',
              expiration: { maxEntries: 200, maxAgeSeconds: 7 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: /^https:\/\/verses\.quran\.com/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'quran-audio',
              expiration: { maxEntries: 500, maxAgeSeconds: 30 * 24 * 60 * 60 },
              rangeRequests: true,
            },
          },
          {
            urlPattern: /^https:\/\/static\.qurancdn\.com\/fonts\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'qcf-fonts',
              expiration: { maxEntries: 650, maxAgeSeconds: 90 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: /^https:\/\/audio\.qurancdn\.com\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'quran-word-audio',
              expiration: { maxEntries: 1000, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: /\/data\/mushaf-layout\.json$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mushaf-layout-data',
              expiration: { maxEntries: 5, maxAgeSeconds: 365 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: /\/data\/ayahinfo\.json$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'ayahinfo-data',
              expiration: { maxEntries: 5, maxAgeSeconds: 365 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: /^https:\/\/files\.quran\.app\/hafs\/madani\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mushaf-page-images',
              expiration: { maxEntries: 650, maxAgeSeconds: 365 * 24 * 60 * 60 },
            },
          },
        ],
      },
      manifest: {
        name: 'Mushaf Al-Qari',
        short_name: 'Mushaf Al-Qari',
        description: 'Read, listen to, and study the Noble Quran',
        theme_color: '#0f172a',
        background_color: '#ffffff',
        display: 'minimal-ui',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        ],
      },
    }),
  ],
})

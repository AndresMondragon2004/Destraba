import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [],
      manifest: {
        name: 'Destraba: Inglés al oído',
        short_name: 'Destraba',
        description:
          'Destraba tu oído y tu voz para inglés real del día a día, viajes y trabajo remoto en 5 minutos al día. 100% gratis, local-first y sin conexión.',
        lang: 'es',
        theme_color: '#121118',
        background_color: '#121118',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        // Precache ONLY app shell + pack manifest (+ manifest.icons added automatically once by includeManifestIcons).
        // ZERO MP3s in precache! All /audio/*.mp3 flow through CacheFirst + RangeRequestsPlugin for iOS Safari 206 compliance.
        globPatterns: ['**/*.{js,css,html,woff2}', 'packs/manifest.json'],
        globIgnores: [
          'icons/**',
          'assets/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese,extra}-*.woff2',
        ],
        runtimeCaching: [
          {
            urlPattern: /\/audio\/.*\.mp3$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'destraba-audio-v1',
              rangeRequests: true,
              cacheableResponse: {
                statuses: [200],
              },
              expiration: {
                maxEntries: 2500,
                maxAgeSeconds: 60 * 60 * 24 * 180,
              },
            },
          },
          {
            urlPattern: /\/packs\/.*\.json$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'destraba-packs-v1',
              cacheableResponse: {
                statuses: [200],
              },
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 60 * 24 * 60,
              },
            },
          },
        ],
      },
    }),
  ],
});

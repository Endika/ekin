import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { VitePWA } from 'vite-plugin-pwa'

const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf-8'),
)

export default defineConfig(({ mode }) => ({
  base: '/ekin/',
  define: { __APP_VERSION__: JSON.stringify(version) },
  // Component tests mount Svelte in jsdom, and Svelte serves its server build unless the
  // browser condition is set. Only add it under test: setting `conditions` at all in dev
  // or build replaces Vite's own defaults and the app fails to mount.
  ...(mode === 'test' ? { resolve: { conditions: ['browser'] } } : {}),
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Ekin',
        short_name: 'Ekin',
        description: 'Bodyweight home workouts',
        theme_color: '#141019',
        background_color: '#141019',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/ekin/',
        scope: '/ekin/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,woff2}'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.hostname === 'raw.githubusercontent.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'exercise-images',
              expiration: { maxEntries: 1000 },
            },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['tests/setup.ts'],
    coverage: {
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['**/*.d.ts'],
      reporter: ['text'],
      thresholds: {
        autoUpdate: (value: number) => Math.floor(value),
        lines: 100,
        branches: 96,
        functions: 100,
        statements: 100,
      },
    },
  },
}))

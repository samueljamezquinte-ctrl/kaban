import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png', 'splash/*.png'],
      manifest: {
        name: 'Kaban', short_name: 'Kaban',
        description: 'Personal and household finance tracker',
        display: 'standalone', orientation: 'portrait', start_url: '/', scope: '/',
        theme_color: '#f7f6f2', background_color: '#f7f6f2',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // Only the app's own files are cached. Financial data from Supabase is never cached here.
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg}'], maximumFileSizeToCacheInBytes: 3_000_000, navigateFallback: '/index.html' },
    }),
  ],
})

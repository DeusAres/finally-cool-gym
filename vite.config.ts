import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// mode "single": un unico index.html autosufficiente (apribile anche da file://)
export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 2000,
  },
  plugins:
    mode === 'single'
      ? [viteSingleFile()]
      : [
          VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icon.svg'],
            workbox: { globPatterns: ['**/*.{js,css,html,svg,woff,woff2,csv}'] },
            manifest: {
              name: 'Finally Cool Gym',
              short_name: 'CoolGym',
              description: 'Scanditore di ripetizioni con guida 3D pixel art',
              theme_color: '#1a1c2c',
              background_color: '#1a1c2c',
              display: 'standalone',
              orientation: 'any',
              icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
            },
          }),
        ],
}));

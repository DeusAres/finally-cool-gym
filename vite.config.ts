import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync } from 'node:fs';

// versione: package.json + istante della build (ogni deploy ha un id diverso).
// version.txt (mai in cache) è come la PWA scopre che c'è una build nuova.
const VERSION: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
const BUILD_ID = `${VERSION}-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;

// mode "single": un unico index.html autosufficiente (apribile anche da file://)
export default defineConfig(({ mode }) => ({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(VERSION),
    __BUILD_ID__: JSON.stringify(BUILD_ID),
    __PWA__: JSON.stringify(mode !== 'single'),
  },
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 2000,
  },
  plugins:
    mode === 'single'
      ? [viteSingleFile()]
      : [
          { name: 'version-txt', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.txt', source: BUILD_ID }); } },
          VitePWA({
            registerType: 'autoUpdate',
            injectRegister: null, // registrazione e aggiornamento gestiti in src/update.ts
            includeAssets: ['icon.svg'],
            workbox: {
              globPatterns: ['**/*.{js,css,html,svg,woff,woff2,csv,mp3}'],
              maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
              skipWaiting: true,
              clientsClaim: true,
              cleanupOutdatedCaches: true,
              navigateFallbackDenylist: [/version\.txt/],
            },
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

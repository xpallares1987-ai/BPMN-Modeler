import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), VitePWA({
      registerType: 'autoUpdate',

      workbox: {
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,ttf,eot,wasm}'],
        runtimeCaching: [
          {
            urlPattern: /.*\.(?:woff2?|eot|ttf|otf)$/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'fonts-cache',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          }
        ]
      },

      manifest: {
        name: 'Freight Forwarder Modeling Suite',
        short_name: 'FreightSuite',
        description: 'BPMN, DMN, Form, and SQLite WASM modeling suite for international freight forwarding.',
        theme_color: '#1d4ed8',
        background_color: '#ffffff',
        display: 'standalone',
        icons: [
          {
            src: '/pwa-icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          },
          {
            src: '/pwa-icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      }
    })],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/bpmn-js') || id.includes('/bpmn-moddle') || id.includes('/bpmn-auto-layout') || id.includes('/bpmn-js-differ') || id.includes('/diagram-js')) {
              return 'vendor-bpmn';
            }
            if (id.includes('/dmn-js')) return 'vendor-dmn';
            if (id.includes('/@bpmn-io/form-js')) return 'vendor-form';
            if (id.includes('/recharts') || id.includes('/d3')) return 'vendor-charts';
            if (id.includes('/jspdf') || id.includes('/html2canvas') || id.includes('/html-to-image')) {
              return 'vendor-pdf';
            }
            if (id.includes('/sql.js')) return 'vendor-sql';
            if (id.includes('/lucide-react')) return 'vendor-icons';
            if (id.includes('/react-dom') || id.includes('/react/')) return 'vendor-react';
            return undefined;
          },
        },
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig({
  envPrefix: ['VITE_'],
  server: {
    host: "0.0.0.0",
    port: 8080,
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        name: 'Hosteliq',
        short_name: 'Hosteliq',
        description: 'Modern Hostel & Accommodation Management Platform',
        theme_color: '#9333ea',
        background_color: '#ffffff',
        display: 'standalone'
      },
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\/.*/, /^\/auth\/.*/, /^\/sitemap\.xml$/, /^\/robots\.txt$/],
        // Exclude heavy isolated bundles from initial PWA precache so they load strictly on demand
        globIgnores: ['**/vendor-three-*.js', '**/vendor-pdf-*.js', '**/vendor-sheets-*.js'],
        runtimeCaching: [
          {
            // Strictly NEVER cache API responses in ServiceWorker CacheStorage
            urlPattern: /^\/api\/.*/i,
            handler: 'NetworkOnly',
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /(?:[\\/]node_modules[\\/](?:react|react-dom|scheduler|react-router-dom|react-router)[\\/]|vite[\\/]preload-helper)/,
              priority: 60,
            },
            {
              name: 'vendor-ui',
              test: /[\\/]node_modules[\\/](?:lucide-react|framer-motion|@radix-ui|clsx|tailwind-merge|class-variance-authority)[\\/]/,
              priority: 50,
            },
            {
              name: 'vendor-query',
              test: /[\\/]node_modules[\\/]@tanstack[\\/]react-query[\\/]/,
              priority: 45,
            },
            {
              name: 'vendor-socket',
              test: /[\\/]node_modules[\\/]socket\.io-client[\\/]/,
              priority: 45,
            },
            {
              name: 'vendor-three',
              test: /[\\/]node_modules[\\/](?:three|@react-three)[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-sheets',
              test: /[\\/]node_modules[\\/]xlsx[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-pdf',
              test: /[\\/]node_modules[\\/](?:jspdf|jspdf-autotable|html2canvas)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-charts',
              test: /[\\/]node_modules[\\/]recharts[\\/]/,
              priority: 30,
            },
          ],
        },
      },
    }
  },
});

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

function formatBuildUpdatedAtWib(date: Date): string {
  const parts = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  return `${get('day')} ${get('month')} ${get('year')}, ${get('hour')}.${get('minute')} WIB`;
}

function normalizeBasePath(value?: string): string {
  const trimmed = (value || '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export default defineConfig(() => {
  const base = normalizeBasePath(process.env.VITE_BASE);
  const pkg = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8')
  ) as { version?: string };
  const buildDate = new Date();
  const buildId = String(buildDate.getTime());
  const appVersion = pkg.version || '3.1';
  const appUpdatedAt = formatBuildUpdatedAtWib(buildDate);
  const versionManifestPayload = JSON.stringify({
    version: appVersion,
    buildId,
    updatedAt: appUpdatedAt,
  });

  return {
    base,
    define: {
      __APP_UPDATED_AT__: JSON.stringify(appUpdatedAt),
      __APP_VERSION__: JSON.stringify(appVersion),
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.png',
          'apple-touch-icon.png',
          'assets/splash-mascot.webp',
          'assets/aistudio/Gemini_Generated_Image_iza477iza477iza4_cb376944.jpeg',
        ],
        manifest: {
          id: base,
          name: 'Co-Pilot Kelas Saku',
          short_name: 'Kelas Saku',
          description:
            'Asisten belajar Socratic ramah siswa SD dan studio pedagogi guru.',
          theme_color: '#1B4D8E',
          background_color: '#F4F8FB',
          display: 'standalone',
          start_url: base,
          scope: base,
          icons: [
            {
              src: `${base}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpeg,jpg,webp,woff,woff2}'],
          globIgnores: [
            '**/version.json',
            'assets/aistudio/image_*.png',
            'src/assets/images/*',
          ],
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/version\.json$/,
            /^\/manifest\.webmanifest$/,
          ],
          runtimeCaching: [
            {
              urlPattern: /\/(version\.json|sw\.js|registerSW\.js)(\?.*)?$/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      {
        name: 'emit-version-manifest',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url?.split('?')[0] === '/version.json') {
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.setHeader(
                'Cache-Control',
                'no-store, no-cache, must-revalidate, proxy-revalidate'
              );
              res.setHeader('Pragma', 'no-cache');
              res.setHeader('Expires', '0');
              res.end(versionManifestPayload);
              return;
            }
            next();
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(path.join(distDir, 'version.json'), versionManifestPayload, 'utf-8');
          }
        },
      },
      // Mencegah error "[vite] TypeError: Cannot read properties of undefined (reading 'send')"
      // saat HMR dinonaktifkan (DISABLE_HMR=true) di lingkungan preview.
      {
        name: 'guard-vite-client-ws-send',
        apply: 'serve',
        transform(code: string, id: string) {
          if (
            id.includes('@vite/client') ||
            id.endsWith('/vite/dist/client/client.mjs')
          ) {
            const target = 'ws.send(JSON.stringify(data));';
            if (code.includes(target)) {
              return {
                code: code.replace(
                  target,
                  'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));'
                ),
                map: null,
              };
            }
          }
          return null;
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

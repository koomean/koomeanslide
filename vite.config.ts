import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { zipSync } from 'fflate';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/** Licences ask that their notice goes along with every copy, so the site carries those of all packages built into it. */
const licences = (): Plugin => ({
  name: 'licences', apply: 'build',
  generateBundle() {
    const folders = new Set(['node_modules/pdfjs-dist']);
    for (const id of this.getModuleIds()) { const m = /^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id); if (m) folders.add(m[1]); }
    const texts = [...folders].filter(f => existsSync(join(f, 'package.json'))).map(folder => {
      const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as Record<string, string>;
      const files = [folder, join(folder, 'standard_fonts')].flatMap(d => (existsSync(d) ? readdirSync(d).filter(f => /^(licen[cs]e|notice|copying)/i.test(f)).map(f => join(d, f)) : []));
      return `${name} ${version}, ${license}\n\n${files.map(f => readFileSync(f, 'utf8').trim()).join('\n\n')}`;
    });
    this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: `Koo Mean Slide contains these packages.\n\n${[...new Set(texts)].sort().join(`\n\n${'-'.repeat(80)}\n\n`)}\n` });
  },
});

/** The skill for AI assistants, as a ZIP file with its folder in it and as one text, at the addresses that src/ai/AiPage.tsx names. */
const skill = (): Plugin => {
  const at = 'skills/koo-mean-slide';
  // The same files always give the same ZIP, so a build without changes changes nothing on the site.
  const zip = () => zipSync(Object.fromEntries(readdirSync(at, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && /^[\w-]+\.(?:md|txt|py)$/.test(f.name)).map(f => join(f.parentPath, f.name)).sort()
    .map(file => [relative('skills', file), new Uint8Array(readFileSync(file))])), { level: 9, mtime: '2026-01-01T00:00:00' });
  const files = { 'koo-mean-slide-skill.zip': zip, 'koo-mean-slide-skill.md': () => readFileSync(`${at}.md`) };
  return {
    name: 'skill',
    generateBundle() { for (const [fileName, source] of Object.entries(files)) this.emitFile({ type: 'asset', fileName, source: source() }); },
    configureServer(server) { for (const [name, source] of Object.entries(files)) server.middlewares.use(`/${name}`, (_, response) => { response.setHeader('Content-Type', name.endsWith('.zip') ? 'application/zip' : 'text/markdown; charset=utf-8'); response.end(source()); }); },
  };
};

export default defineConfig({
  plugins: [
    react(),
    licences(),
    skill(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'Koo Mean Slide', short_name: 'Slide', description: 'Make, animate and present slides',
        theme_color: '#eef1f5', background_color: '#eef1f5', display: 'standalone', start_url: '/', lang: 'en',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The font of new decks comes along, so the first one looks right without a connection too.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,webp}', 'fonts/ibm-plex-sans-thai-{latin,thai}-{400,600,700}-normal.woff2'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/index.html',
        // Files at the top, such as the skill and the licences, are no pages of the app.
        navigateFallbackDenylist: [/^\/api\//, /^\/s\//, /^\/[^/]+\.[a-z]+$/],
        runtimeCaching: [
          { urlPattern: /\/fonts\/.*\.woff2$/, handler: 'CacheFirst', options: { cacheName: 'fonts', expiration: { maxEntries: 400 } } },
          { urlPattern: /\/assets\/.*\.(bcmap|pfb|ttf|wasm)$/, handler: 'CacheFirst', options: { cacheName: 'pdf-parts', expiration: { maxEntries: 220 } } },
        ],
      },
    }),
  ],
  server: { port: 5178, strictPort: true, proxy: { '/api': 'http://127.0.0.1:8788' } },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'], environment: 'node', testTimeout: 20_000 },
});

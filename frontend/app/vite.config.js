import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { solanaTurnkeyStorage } from './solana-turnkey-storage.js';

const appDir = path.dirname(fileURLToPath(import.meta.url));

function normalizeViteId(id = '') {
  return id.replaceAll(path.win32.sep, path.posix.sep);
}

export function turnkeyBrowserNodecryptoStub() {
  const stubPath = path.resolve(appDir, 'src/lib/turnkeyNodecryptoBrowserStub.js');

  return {
    name: 'turnkey-browser-nodecrypto-stub',
    enforce: 'pre',
    resolveId(source, importer) {
      const normalizedSource = normalizeViteId(source);
      const normalizedImporter = normalizeViteId(importer);
      const isNodecryptoImport = normalizedSource === './nodecrypto.mjs'
        || normalizedSource === './nodecrypto.js'
        || normalizedSource.endsWith('/node_modules/@turnkey/api-key-stamper/dist/nodecrypto.mjs')
        || normalizedSource.endsWith('/node_modules/@turnkey/api-key-stamper/dist/nodecrypto.js')
        || normalizedSource.endsWith('/@turnkey/api-key-stamper/dist/nodecrypto.mjs')
        || normalizedSource.endsWith('/@turnkey/api-key-stamper/dist/nodecrypto.js');
      const fromApiKeyStamper = normalizedImporter.endsWith('/node_modules/@turnkey/api-key-stamper/dist/index.mjs')
        || normalizedImporter.endsWith('/node_modules/@turnkey/api-key-stamper/dist/index.js');

      if (isNodecryptoImport && (fromApiKeyStamper || normalizedSource.includes('/@turnkey/api-key-stamper/dist/'))) {
        return stubPath;
      }

      return null;
    },
  };
}

function solanaPreviewHtml() {
  const stylesheets = ['base.css', 'components.css', 'sections.css'];
  return {
    name: 'solana-preview-html',
    transformIndexHtml(html) {
      const tournamentHtml = html.replaceAll('href="/css/', 'href="/solana/css/');
      return {
        html: tournamentHtml,
        tags: [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' } }],
      };
    },
    async generateBundle() {
      await Promise.all(stylesheets.map(async name => {
        const source = await fs.readFile(path.resolve(appDir, '../css', name));
        this.emitFile({ type: 'asset', fileName: `css/${name}`, source });
      }));
    },
  };
}

export default defineConfig({
  base: '/solana/',
  root: path.resolve(appDir, 'points'),
  envDir: path.resolve(appDir, '../..'),
  plugins: [turnkeyBrowserNodecryptoStub(), solanaPreviewHtml(), solanaTurnkeyStorage(), react()],
  build: {
    outDir: path.resolve(appDir, '../solana'),
    emptyOutDir: true,
  },
  resolve: {
    alias: {
      '/css': path.resolve(appDir, '../css'),
      '@app': path.resolve(appDir, 'src'),
      crypto: path.resolve(appDir, 'src/lib/browserCryptoModule.js'),
    },
  },
  server: {
    proxy: {
      '/solana/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});

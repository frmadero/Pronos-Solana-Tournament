import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { solanaTurnkeyStorage } from './solana-turnkey-storage.js';
import {
  MVP_ACCESS_COOKIE_NAME,
  buildMvpAccessCookie,
  readCookie,
  verifyMvpAccessCookie,
  verifyMvpAccessPassword,
} from '../api/_lib/mvp-access-gate.js';
import {
  buildVideoAccessCookie,
  readVideoAccessCookie,
  verifyVideoAccessCookie,
  verifyVideoAccessPassword,
} from '../api/_lib/video-access-gate.js';
import {
  buildDemoAccessCookie,
  readDemoAccessCookie,
  verifyDemoAccessCookie,
  verifyDemoAccessPassword,
} from '../api/_lib/demo-access-gate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const nodeModuleSegment = `${path.sep}node_modules${path.sep}`;

const rootEnv = process.env.PRONOS_LOCAL_JUDGE === '1' ? {} : loadEnv(process.env.NODE_ENV || 'development', repoRoot, '');
for (const [key, value] of Object.entries(rootEnv)) {
  if (process.env[key] == null) process.env[key] = value;
}

function matchesNodeModule(id, names) {
  return names.some((name) => (
    id.includes(`${nodeModuleSegment}${name}${path.sep}`)
    || id.includes(`${nodeModuleSegment}${name}.js`)
  ));
}

function manualChunks(id) {
  if (!id.includes(nodeModuleSegment)) return null;

  if (matchesNodeModule(id, [
    'react-globe.gl',
    'globe.gl',
    'three',
    'three-globe',
    'three-render-objects',
    'three-conic-polygon-geometry',
    'three-geojson-geometry',
    'three-slippy-map-globe',
    '@tweenjs/tween.js',
    '@turf/boolean-point-in-polygon',
    'accessor-fn',
    'd3-array',
    'd3-color',
    'd3-delaunay',
    'd3-format',
    'd3-geo',
    'd3-geo-voronoi',
    'd3-interpolate',
    'd3-octree',
    'd3-scale',
    'd3-scale-chromatic',
    'd3-selection',
    'd3-time',
    'd3-time-format',
    'd3-tricontour',
    'data-bind-mapper',
    'delaunator',
    'earcut',
    'float-tooltip',
    'frame-ticker',
    'h3-js',
    'index-array-by',
    'jerrypick',
    'kapsule',
    'lodash-es',
    'polished',
    'point-in-polygon-hao',
    'robust-predicates',
    'loose-envify',
    'object-assign',
    'prop-types',
    'react-kapsule',
    'react-is',
    'tinycolor2',
    'topojson-client',
    'tslib',
    'world-atlas',
    '@turf/helpers',
    '@turf/invariant',
  ])) {
    return 'globe-vendor';
  }

  if (matchesNodeModule(id, ['react', 'react-dom', 'scheduler'])) {
    return 'react-vendor';
  }

  if (matchesNodeModule(id, ['react-router', 'react-router-dom', '@remix-run/router'])) {
    return 'router-vendor';
  }

  if (matchesNodeModule(id, ['@sentry'])) {
    return 'sentry-vendor';
  }

  if (matchesNodeModule(id, ['@safe-global'])) {
    return 'safe-vendor';
  }

  if (matchesNodeModule(id, ['@solana', 'rpc-websockets', 'jayson', 'superstruct'])) {
    return 'solana-vendor';
  }

  if (matchesNodeModule(id, ['ethers', '@ethersproject', 'bn.js', 'elliptic'])) {
    return 'ethers-vendor';
  }

  if (matchesNodeModule(id, ['viem', 'abitype', 'ox', '@scure', '@adraffy'])) {
    return 'viem-vendor';
  }

  if (matchesNodeModule(id, ['@peculiar', 'reflect-metadata', 'asn1js', 'pvtsutils', 'pvutils', 'tsyringe'])) {
    return 'crypto-vendor';
  }

  if (matchesNodeModule(id, ['@turnkey', '@hpke', '@noble', 'jose', 'buffer', 'safe-buffer', 'base64-js', 'ieee754',
    'base-x', 'bs58', 'bs58check', 'cross-fetch', 'node-fetch'])) {
    return 'turnkey-vendor';
  }

  return 'vendor';
}

function normalizeViteId(id = '') {
  return id.replaceAll(path.win32.sep, path.posix.sep);
}

function readRequestJson(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res, status, payload, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  for (const [key, value] of Object.entries(headers)) {
    res.setHeader(key, value);
  }
  res.end(JSON.stringify(payload));
}

function sendText(res, status, body, headers = {}) {
  res.statusCode = status;
  for (const [key, value] of Object.entries(headers)) {
    res.setHeader(key, value);
  }
  res.end(body);
}

function sharedCssDevMiddleware() {
  const cssDir = path.resolve(__dirname, '../css');
  const prefixes = ['/css/', '/mvp/css/', '/points/css/', '/solana/css/'];

  return {
    name: 'shared-css-dev-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0] || '';
        const prefix = prefixes.find(item => url.startsWith(item));
        if (!prefix) return next();

        const relativePath = decodeURIComponent(url.slice(prefix.length));
        if (!relativePath || relativePath.includes('..') || path.isAbsolute(relativePath)) {
          return sendText(res, 400, 'Bad CSS path', { 'Content-Type': 'text/plain' });
        }

        try {
          const file = path.join(cssDir, relativePath);
          const body = await fs.readFile(file, 'utf8');
          return sendText(res, 200, body, {
            'Content-Type': 'text/css; charset=utf-8',
            'Cache-Control': 'no-cache',
          });
        } catch {
          return next();
        }
      });
    },
  };
}

function pointsRootDemoDevMiddleware() {
  return {
    name: 'points-root-demo-dev-middleware',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (process.env.BUILD_TARGET !== 'points') return next();
        const rawUrl = req.url || '';
        const [pathname, query = ''] = rawUrl.split('?');
        // The presentation demo gate serves the points
        // bundle without changing the browser URL, so App.jsx still sees
        // /demo in window.location and renders the gate.
        if (/^\/(demo|points-demo)\/?$/.test(pathname)) {
          req.url = `/points/${query ? `?${query}` : ''}`;
          return next();
        }
        if (/^\/ris26(?:\/|$)/.test(pathname)) {
          req.url = `/points/${query ? `?${query}` : ''}`;
          return next();
        }
        return next();
      });
    },
  };
}

function mvpAccessDevGate() {
  return {
    name: 'mvp-access-dev-gate',
    configureServer(server) {
      server.middlewares.use('/api/mvp-access', async (req, res, next) => {
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          return res.end();
        }

        if (req.method === 'GET') {
          const cookie = readCookie(req.headers, MVP_ACCESS_COOKIE_NAME);
          return sendJson(res, 200, { ok: verifyMvpAccessCookie(cookie) });
        }

        if (req.method !== 'POST') {
          return sendJson(res, 405, { error: 'GET or POST only' });
        }

        const body = await readRequestJson(req);
        const result = verifyMvpAccessPassword(body.password);
        if (!result.ok) {
          return sendJson(res, result.status, { error: result.error });
        }

        return sendJson(res, 200, { ok: true }, {
          'Set-Cookie': buildMvpAccessCookie({ headers: req.headers }),
        });
      });
    },
  };
}

function videoAccessDevGate() {
  return {
    name: 'video-access-dev-gate',
    configureServer(server) {
      server.middlewares.use('/api/video-access', async (req, res, next) => {
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          return res.end();
        }

        if (req.method === 'GET') {
          const cookie = readVideoAccessCookie(req.headers);
          return sendJson(res, 200, { ok: verifyVideoAccessCookie(cookie) });
        }

        if (req.method !== 'POST') {
          return sendJson(res, 405, { error: 'GET or POST only' });
        }

        const body = await readRequestJson(req);
        const result = verifyVideoAccessPassword(body.password);
        if (!result.ok) {
          return sendJson(res, result.status, { error: result.error });
        }

        return sendJson(res, 200, { ok: true }, {
          'Set-Cookie': buildVideoAccessCookie({ headers: req.headers }),
        });
      });
    },
  };
}

// Same shape as videoAccessDevGate, against the presentation demo's own
// cookie and password. Both import the real gate module so dev and the
// serverless handler can never drift apart.
function demoAccessDevGate() {
  return {
    name: 'demo-access-dev-gate',
    configureServer(server) {
      server.middlewares.use('/api/demo-access', async (req, res, next) => {
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          return res.end();
        }

        if (req.method === 'GET') {
          const cookie = readDemoAccessCookie(req.headers);
          return sendJson(res, 200, { ok: verifyDemoAccessCookie(cookie) });
        }

        if (req.method !== 'POST') {
          return sendJson(res, 405, { error: 'GET or POST only' });
        }

        const body = await readRequestJson(req);
        const result = verifyDemoAccessPassword(body.password);
        if (!result.ok) {
          return sendJson(res, result.status, { error: result.error });
        }

        return sendJson(res, 200, { ok: true }, {
          'Set-Cookie': buildDemoAccessCookie({ headers: req.headers }),
        });
      });
    },
  };
}

function parseCookies(header = '') {
  const cookies = {};
  for (const item of String(header || '').split(';')) {
    const index = item.indexOf('=');
    if (index < 0) continue;
    const key = item.slice(0, index).trim();
    const value = item.slice(index + 1).trim();
    if (key) cookies[key] = decodeURIComponent(value);
  }
  return cookies;
}

function ris26DevApiMiddleware() {
  const cookieName = 'pronos_ris26_player_dev';
  const now = () => new Date().toISOString();
  const guesses = new Map();

  function visitorKey(req, res) {
    const cookies = parseCookies(req.headers?.cookie);
    const existing = String(cookies[cookieName] || '').trim();
    if (existing) return existing;
    const generated = randomUUID();
    res.setHeader('Set-Cookie', `${cookieName}=${encodeURIComponent(generated)}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax`);
    return generated;
  }

  function makePayload(req) {
    const cookies = parseCookies(req.headers?.cookie);
    const own = guesses.get(cookies[cookieName]);
    const values = [...guesses.values()];
    const total = values.length;
    const sum = values.reduce((acc, item) => acc + item.guess, 0);
    const counts = new Map();
    for (const item of values) counts.set(item.guess, (counts.get(item.guess) || 0) + 1);
    return {
      ok: true,
      event: {
        key: 'ris26',
        title: 'RIS 26',
        question: '¿Cuántas pelotas de ping-pong hay en el frasco?',
      },
      stats: {
        total,
        mean: total ? Number((sum / total).toFixed(1)) : null,
        min: total ? Math.min(...values.map(item => item.guess)) : null,
        max: total ? Math.max(...values.map(item => item.guess)) : null,
        updatedAt: total ? values.slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0].updatedAt : null,
      },
      distribution: [...counts.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([value, count]) => ({ value, count, pct: total ? Number(((count / total) * 100).toFixed(1)) : 0 })),
      recent: values
        .slice()
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
        .slice(0, 8)
        .map(item => ({ displayName: item.displayName, guess: item.guess, updatedAt: item.updatedAt })),
      ownGuess: own ? { guess: own.guess, displayName: own.displayName, updatedAt: own.updatedAt } : null,
    };
  }

  return {
    name: 'ris26-dev-api-middleware',
    configureServer(server) {
      server.middlewares.use('/api/ris26', async (req, res) => {
        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          return res.end();
        }
        if (req.method === 'GET') {
          return sendJson(res, 200, makePayload(req));
        }
        if (req.method !== 'POST') {
          return sendJson(res, 405, { error: 'method_not_allowed' });
        }
        const body = await readRequestJson(req);
        const guess = Number(body.guess);
        if (!Number.isInteger(guess) || guess < 1 || guess > 10000) {
          return sendJson(res, 400, { error: 'invalid_guess' });
        }
        const key = visitorKey(req, res);
        guesses.set(key, {
          guess,
          displayName: String(body.displayName || '').trim().slice(0, 40) || null,
          updatedAt: now(),
        });
        return sendJson(res, 200, { ok: true, guess: guesses.get(key) });
      });
    },
  };
}


export function turnkeyBrowserNodecryptoStub() {
  const stubPath = path.resolve(__dirname, 'src/lib/turnkeyNodecryptoBrowserStub.js');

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
      const tournamentHtml = html.replace('    <link rel="manifest" href="/points/site.webmanifest" />\n', '')
        .replaceAll('href="/points/', 'href="/solana/')
        .replaceAll('href="/css/', 'href="/solana/css/');
      return {
        html: tournamentHtml,
        tags: [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' } }],
      };
    },
    async generateBundle() {
      await Promise.all(stylesheets.map(async name => {
        const source = await fs.readFile(path.resolve(__dirname, '../css', name));
        this.emitFile({ type: 'asset', fileName: `css/${name}`, source });
      }));
    },
  };
}

function solanaScopedUrls() {
  const clientRoots = ['src', 'points/src'].map(dir => normalizeViteId(path.resolve(__dirname, dir)) + '/');
  const rootUrl = /^\/(?:api|css)(?=[/?#]|$)/;
  return {
    name: 'solana-scoped-urls',
    enforce: 'post',
    transform(code, id) {
      const normalizedId = normalizeViteId(id);
      if (!clientRoots.some(root => normalizedId.startsWith(root)) || !/\.[jt]sx?$/.test(normalizedId)) return null;
      if (!code.includes('/api') && !code.includes('/css')) return null;

      const positions = [];
      const nodes = [this.parse(code)];
      for (const node of nodes) {
        if (node.type === 'Literal' && typeof node.value === 'string' && rootUrl.test(node.value)) {
          positions.push(node.start + 1);
        } else if (node.type === 'TemplateElement' && rootUrl.test(node.value.raw)) {
          positions.push(node.start);
        }
        for (const child of Object.values(node)) {
          if (Array.isArray(child)) nodes.push(...child.filter(item => item?.type));
          else if (child?.type) nodes.push(child);
        }
      }
      if (positions.length === 0) return null;

      positions.sort((left, right) => left - right);
      const pieces = [];
      let start = 0;
      for (const position of new Set(positions)) {
        pieces.push(code.slice(start, position), '/solana');
        start = position;
      }
      pieces.push(code.slice(start));
      return { code: pieces.join(''), map: null };
    },
  };
}

const target = ['points', 'solana'].includes(process.env.BUILD_TARGET) ? process.env.BUILD_TARGET : 'mvp';
const isSolana = target === 'solana';
if (isSolana && process.env.VERCEL_ENV
  && (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_GIT_COMMIT_REF !== 'worm-tournament')) {
  throw new Error('The Solana build requires the worm-tournament Preview.');
}

export default defineConfig({
  plugins: [pointsRootDemoDevMiddleware(), sharedCssDevMiddleware(), mvpAccessDevGate(), videoAccessDevGate(), demoAccessDevGate(), ris26DevApiMiddleware(), turnkeyBrowserNodecryptoStub(), isSolana && [solanaPreviewHtml(), solanaScopedUrls(), solanaTurnkeyStorage()], react()],
  base: `/${target}/`,
  root: target === 'mvp' ? __dirname : path.resolve(__dirname, 'points'),
  define: {
    'import.meta.env.VITE_VERCEL_ENV': JSON.stringify(process.env.VERCEL_ENV || process.env.VITE_VERCEL_ENV || ''),
  },
  build: {
    outDir: path.resolve(__dirname, '..', target),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks,
      },
    },
  },
  resolve: {
    alias: {
      '/css': path.resolve(__dirname, '../css'),
      '@app': path.resolve(__dirname, 'src'),
      crypto: path.resolve(__dirname, 'src/lib/browserCryptoModule.js'),
    },
  },
  // Dev-server proxy. Default target = localhost vercel-dev so a
  // running `vercel dev` instance handles /api/*. Set
  // VITE_API_PROXY_TARGET=https://pronos.io to talk directly to
  // production from a local dev server (only useful for read-only
  // smoke tests — write endpoints reject cross-origin requests via
  // the M7 CSRF guard in api/_lib/cors.js).
  //
  // M9 from the 2026-03-31 security audit: previous default was
  // https://pronos.io, which made local dev forms hit live data —
  // easy way to mistakenly write to prod from a feature branch.
  server: {
    proxy: {
      [isSolana ? '/solana/api' : '/api']: {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});

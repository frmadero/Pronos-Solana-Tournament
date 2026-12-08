import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { build, preview } from 'vite';
import { createJudgeRecordingSession } from '../../api/solana-recording-session.js';
import { createJudgeWormCatalog } from './judge-worm-catalog.mjs';

const host = '127.0.0.1';
const base = '/solana/';
const { values } = parseArgs({ options: {
  port: { type: 'string', default: '4173' },
  devnet: { type: 'boolean', default: false },
} });
if (!/^\d{1,5}$/.test(values.port) || Number(values.port) > 65535) throw new Error('Use a port between 0 and 65535.');

// The demo's build and API use their own configuration, even in a checkout
// with environment files or exported service credentials.
for (const name of Object.keys(process.env)) {
  if (name.startsWith('VITE_')) delete process.env[name];
}
process.env.NODE_ENV = 'production';
if (values.devnet) {
  process.env.WORM_PREVIEW_ENABLED = 'true';
  process.env.WORM_SOLANA_DEVNET_ENABLED = 'true';
}
const { default: appConfig } = await import('../vite.config.js');

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson(req, maxBytes) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxBytes) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return null; }
}

function demoRoutes() {
  const { markets, respond } = createJudgeWormCatalog();
  return new Map([
    ['solana-recording-session', createJudgeRecordingSession(markets)],
    ['worm-preview', (req, res, params) => {
      if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' });
      const { status, body } = respond(params);
      return res.status(status).json(body);
    }],
  ]);
}

async function devnetRoutes() {
  const [previewApi, pilotApi, adminApi, initOtp, verifyOtp, me, logout] = await Promise.all([
    import('../../api/worm-preview.js'),
    import('../../api/worm-solana-demo.js'),
    import('../../api/solana-admin.js'),
    import('../../api/solana-auth/init-otp.js'),
    import('../../api/solana-auth/verify-otp.js'),
    import('../../api/solana-auth/me.js'),
    import('../../api/solana-auth/logout.js'),
  ]);
  const admin = adminApi.createSolanaCatalogAdmin();
  return new Map([
    ['worm-preview', previewApi.default], ['worm-solana-demo', pilotApi.default],
    ['solana-admin/markets', (req, res) => admin(req, res, 'markets')],
    ['solana-admin/toggle-featured', (req, res) => admin(req, res, 'toggle-featured')],
    ['solana-auth/init-otp', initOtp.default], ['solana-auth/verify-otp', verifyOtp.default],
    ['solana-auth/me', me.default], ['solana-auth/logout', logout.default],
  ]);
}

function localServer(routes) {
  const connections = values.devnet ? "'self' https://api.turnkey.com" : "'self'";
  const images = values.devnet ? "'self' data: blob: https:" : "'self' data: blob:";
  const csp = `default-src 'self'; connect-src ${connections}; img-src ${images}; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'none'; form-action 'self'; base-uri 'none'`;
  return {
    name: 'solana-judge-demo',
    transformIndexHtml(html) {
      return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, tag => /\bsrc="(?:\.|\/solana\/)/.test(tag) ? tag : '')
        .replace(/<link\b[^>]*\bhref="https:\/\/[^>]*>/gi, '');
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const address = server.httpServer.address();
        if (req.headers.host !== `${host}:${address?.port}`) return sendJson(res, 403, { error: 'loopback_only' });
        const { pathname, searchParams } = new URL(req.url, `http://${req.headers.host}`);
        res.setHeader('Content-Security-Policy', csp);
        res.setHeader('Referrer-Policy', 'same-origin');
        if (pathname === '/' || pathname === '/solana') {
          res.writeHead(302, { Location: base }).end();
          return;
        }
        if (!pathname.startsWith(base)) return sendJson(res, 404, { error: 'not_found' });
        if (!pathname.startsWith(`${base}api/`)) return next();
        const handler = routes.get(pathname.slice(`${base}api/`.length));
        if (!handler) return sendJson(res, 404, { error: 'demo_route_unavailable' });
        res.status = status => { res.statusCode = status; return res; };
        res.json = body => sendJson(res, res.statusCode, body);
        const handle = async () => {
          if (req.method === 'POST') req.body = await readJson(req, values.devnet ? 16_384 : 4_096);
          await handler(req, res, searchParams);
        };
        return handle().catch(() => {
          if (!res.headersSent) sendJson(res, 500, { error: 'request_unavailable' });
        });
      });
    },
  };
}

const outDir = await mkdtemp(join(tmpdir(), 'pronos-solana-judge-'));
let server;
async function stop() {
  if (server) {
    await new Promise(resolve => {
      server.httpServer.close(resolve);
      server.httpServer.closeAllConnections();
    });
  }
  await rm(outDir, { recursive: true, force: true });
}

try {
  const routes = values.devnet ? await devnetRoutes() : demoRoutes();
  const config = {
    ...appConfig,
    configFile: false,
    envFile: false,
    plugins: [...appConfig.plugins, localServer(routes)],
    define: {
      ...appConfig.define,
      'import.meta.env.VITE_SOLANA_JUDGE_DEMO': JSON.stringify(String(!values.devnet)),
      'import.meta.env.VITE_SOLANA_OPERATOR_ENABLED': JSON.stringify(String(values.devnet)),
      'import.meta.env.VITE_WORM_SOLANA_WALLET_ENROLLMENT_ENABLED': JSON.stringify(String(values.devnet
        && process.env.WORM_TOURNAMENT_TURNKEY_ENROLLMENT_ENABLED === 'true')),
      'import.meta.env.VITE_WORM_PREVIEW_ENABLED': '"true"',
    },
    build: { ...appConfig.build, outDir, reportCompressedSize: false },
    preview: { host, port: Number(values.port), proxy: {}, cors: false },
  };
  console.log(values.devnet ? 'Building the Pronos Solana Devnet operator app…' : 'Building the offline Pronos Solana demo…');
  await build({ ...config, logLevel: 'error' });
  server = await preview(config);
  const origin = `http://${host}:${server.httpServer.address().port}`;
  if (values.devnet) process.env.SOLANA_AUTH_ORIGIN = origin;
  const description = values.devnet ? 'Solana Devnet operator app.' : 'Sample market data and simulated trades.';
  console.log(`\nOpen ${origin}${base}\n${description} Press Ctrl+C to stop.\n`);
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => { void stop(); });
  }
} catch (error) {
  await stop();
  throw error;
}

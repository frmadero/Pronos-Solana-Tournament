import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { build, preview } from 'vite';
import { createJudgeRecordingSession } from '../../api/solana-recording-session.js';
import { createJudgeWormCatalog } from './judge-worm-catalog.mjs';

const host = '127.0.0.1';
const base = '/solana/';
const { values } = parseArgs({ options: { port: { type: 'string', default: '4173' } } });
if (!/^\d{1,5}$/.test(values.port) || Number(values.port) > 65535) throw new Error('Use a port between 0 and 65535.');

// The demo's build and API use their own configuration, even in a checkout
// with environment files or exported service credentials.
for (const name of Object.keys(process.env)) {
  if (name.startsWith('VITE_')) delete process.env[name];
}
delete process.env.VERCEL_ENV;
process.env.NODE_ENV = 'production';
process.env.BUILD_TARGET = 'solana';
process.env.PRONOS_LOCAL_JUDGE = '1';
const { default: appConfig } = await import('../vite.config.js');

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 4096) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return null; }
}

function judgeServer() {
  const { markets, respond } = createJudgeWormCatalog();
  const recording = createJudgeRecordingSession(markets);
  const pointsReads = new Map([
    ['auth/me', { authenticated: false }],
    ['cycles/current', { cycle: null }],
    ['cycles/history', { cycles: [] }],
    ['leaderboard', { leaderboard: [] }],
    ['markets', { markets: [] }],
    ['social-tasks/catalog', { tasks: [] }],
  ]);
  const csp = "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'none'; form-action 'self'; base-uri 'none'";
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
        const route = pathname.slice(`${base}api/`.length);
        if (route === 'solana-recording-session') {
          res.status = status => { res.statusCode = status; return res; };
          res.json = body => sendJson(res, res.statusCode, body);
          const handle = async () => {
            if (req.method === 'POST') req.body = await readJson(req);
            await recording(req, res);
          };
          return handle().catch(() => sendJson(res, 500, { error: 'recording_unavailable' }));
        }
        if (req.method === 'GET') {
          if (route === 'worm-preview') {
            const { status, body } = respond(searchParams);
            return sendJson(res, status, body);
          }
          const points = route.startsWith('points/') && pointsReads.get(route.slice('points/'.length));
          if (points) return sendJson(res, 200, points);
        }
        return sendJson(res, 404, { error: 'demo_route_unavailable' });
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
  const config = {
    ...appConfig,
    configFile: false,
    envFile: false,
    plugins: [...appConfig.plugins, judgeServer()],
    define: {
      ...appConfig.define,
      'import.meta.env.VITE_SOLANA_JUDGE_DEMO': '"true"',
      'import.meta.env.VITE_WORM_PREVIEW_ENABLED': '"true"',
    },
    build: { ...appConfig.build, outDir, reportCompressedSize: false },
    preview: { host, port: Number(values.port), proxy: {}, cors: false },
  };
  console.log('Building the offline Pronos Solana demo…');
  await build({ ...config, logLevel: 'error' });
  server = await preview(config);
  console.log(`\nOpen http://${host}:${server.httpServer.address().port}${base}\nSample market data and simulated trades. Press Ctrl+C to stop.\n`);
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => { void stop(); });
  }
} catch (error) {
  await stop();
  throw error;
}

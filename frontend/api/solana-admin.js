import { neon } from '@neondatabase/serverless';
import { applyCors } from './_lib/cors.js';
import { requireSolanaAdmin } from './_lib/solana-admin.js';
import { changeWormAdminFeature, listWormAdminMarkets, sendWormAdminFailure } from './_lib/worm-admin.js';
import snapshot from './_lib/worm-tournament-catalog.data.json' with { type: 'json' };

const marketIds = new Set(snapshot.markets.map(row => row.id));
const eventIds = new Set(snapshot.markets.map(row => row.eventId));

export function createSolanaCatalogAdmin({ env = process.env, connect = neon, fetchImpl = globalThis.fetch } = {}) {
  return async function handle(req, res, action) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (applyCors(req, res, { credentials: true })) return;
    const method = { markets: 'GET', 'toggle-featured': 'POST' }[action];
    if (!method || req.method !== method) return res.status(405).json({ error: 'method_not_allowed' });
    const admin = requireSolanaAdmin(req, res, env);
    if (!admin) return;
    if (!env.SOLANA_CATALOG_DATABASE_URL) return res.status(503).json({ error: 'solana_catalog_store_unavailable' });

    try {
      const sql = connect(env.SOLANA_CATALOG_DATABASE_URL);
      if (action === 'markets') {
        const query = Object.fromEntries(new URL(req.url, 'http://localhost').searchParams);
        return res.status(200).json(await listWormAdminMarkets({ query, sql, env, fetchImpl }));
      }
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '') || !req.body
        || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'invalid_request' });
      const { kind, id, featured } = req.body;
      if (featured === true && env.WORM_TOURNAMENT_CATALOG_FROZEN !== 'false'
        && !(kind === 'event' ? eventIds : marketIds).has(id)) {
        return res.status(409).json({ error: 'solana_catalog_not_listed' });
      }
      return res.status(200).json(await changeWormAdminFeature({ body: req.body, admin, sql, env, fetchImpl }));
    } catch (error) {
      return sendWormAdminFailure(res, error);
    }
  };
}

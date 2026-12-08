const ID = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const PREFIX = 'worm-featured:';

export function wormFeaturedKey(kind, id) {
  return (kind === 'event' || kind === 'market') && typeof id === 'string' && ID.test(id)
    ? `${PREFIX}${kind}:${id}` : null;
}

export async function listWormFeaturedPins(sql, { includeDetails = false } = {}) {
  const rows = await sql`
    SELECT key, value, updated_at
    FROM solana_market_settings
    WHERE key LIKE 'worm-featured:%'
    ORDER BY updated_at DESC, key
  `;
  return rows.flatMap(row => {
    const [, kind, id] = row.key.split(':');
    if (wormFeaturedKey(kind, id) !== row.key) return [];
    return [{ kind, id, updatedAt: row.updated_at, ...(includeDetails ? { details: row.value?.details ?? null } : {}) }];
  });
}

export async function loadWormFeaturedPins({ env = process.env, sqlFor } = {}) {
  const connection = env.SOLANA_CATALOG_DATABASE_URL;
  if (!connection) return [];
  const connect = sqlFor ?? (await import('@neondatabase/serverless')).neon;
  return listWormFeaturedPins(connect(connection));
}

export async function setWormFeaturedPin(sql, { kind, id, featured, reviewer, details }) {
  const key = wormFeaturedKey(kind, id);
  if (!key || typeof featured !== 'boolean') throw new TypeError('invalid_worm_feature');
  if (featured) {
    await sql`
      INSERT INTO solana_market_settings (key, value)
      VALUES (${key}, ${JSON.stringify({ reviewer, details })}::jsonb)
      ON CONFLICT (key) DO NOTHING
    `;
  } else {
    await sql`DELETE FROM solana_market_settings WHERE key = ${key}`;
  }
  return { kind, id, featured };
}

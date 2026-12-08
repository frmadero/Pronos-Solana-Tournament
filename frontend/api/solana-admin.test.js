import assert from 'node:assert/strict';
import test from 'node:test';
import { createSolanaCatalogAdmin } from './solana-admin.js';
import { createSessionToken } from './_lib/session.js';
import { WORM_SOLANA_DEMO } from '../shared/worm-solana-demo.js';

const origin = 'http://127.0.0.1:4173';
const operator = {
  email: 'operator@example.com', suborgId: '11111111-1111-1111-1111-111111111111',
  solanaAddress: '11111111111111111111111111111111', sessionProfileId: '22222222-2222-2222-2222-222222222222',
  apiPublicKey: `02${'1'.repeat(64)}`, apiPrivateKey: '2'.repeat(64),
};
const env = {
  SOLANA_AUTH_ORIGIN: origin, SOLANA_SESSION_SECRET: 'test-signing-secret-for-catalog-admin',
  SOLANA_ADMIN_EMAILS: operator.email, WORM_PREVIEW_ENABLED: 'true',
  SOLANA_CATALOG_DATABASE_URL: 'test-catalog-store',
  WORM_TOURNAMENT_TURNKEY_TEST_ACCOUNTS: JSON.stringify([operator]),
};

async function request(handle, { cookie, action = 'markets', body, requestOrigin = origin } = {}) {
  const res = {
    setHeader() {}, status(code) { this.code = code; return this; },
    json(value) { this.body = value; return this; },
  };
  const query = action === 'markets' ? '?kind=event&featured=1' : '';
  await handle({ url: `/solana/api/solana-admin/${action}${query}`, method: body ? 'POST' : 'GET', body,
    socket: { remoteAddress: '127.0.0.1', localAddress: '127.0.0.1', localPort: 4173 },
    headers: { host: '127.0.0.1:4173', cookie, ...(body && { origin: requestOrigin, 'content-type': 'application/json' }) },
  }, res, action);
  return res;
}

test('a demo cookie cannot browse the operator catalog and a permitted Solana session can', async () => {
  const token = createSessionToken({ suborgId: operator.suborgId, email: operator.email }, env);
  const storeReads = [];
  const connect = url => async (strings, ...values) => {
    storeReads.push([url, strings.join('?'), values]);
    return [{ key: `worm-featured:event:${WORM_SOLANA_DEMO.eventId}`, value: { details: { question: 'Precio de SOL' } } }];
  };
  const handle = createSolanaCatalogAdmin({ env, connect });
  assert.equal((await request(handle, { cookie: `pronos_sol_recording=${token}` })).code, 401);
  assert.deepEqual(storeReads, []);
  const cookie = `pronos_solana_session=${token}`;
  const notAdmin = createSolanaCatalogAdmin({ env: { ...env, SOLANA_ADMIN_EMAILS: '' }, connect });
  assert.equal((await request(notAdmin, { cookie })).code, 403);
  assert.deepEqual(storeReads, []);

  const { code, body } = await request(handle, { cookie });
  assert.equal(code, 200);
  assert.equal(body.markets[0].question, 'Precio de SOL');
  assert.match(storeReads[0][1], /FROM solana_market_settings/);
});

test('catalog updates require the app origin and a market in the frozen catalog', async () => {
  const token = createSessionToken({ suborgId: operator.suborgId, email: operator.email }, env);
  const cookie = `pronos_solana_session=${token}`;
  let write;
  const handle = createSolanaCatalogAdmin({ env, connect: () => async (strings, ...parameters) => {
    write = [strings.join('?'), parameters];
  } });
  const action = 'toggle-featured';
  const body = { kind: 'event', id: WORM_SOLANA_DEMO.eventId, featured: false };
  assert.equal((await request(handle, { cookie, action, body, requestOrigin: 'https://elsewhere.example' })).code, 403);
  assert.equal((await request(handle, { cookie, action, body: { ...body, featured: true, id: operator.solanaAddress } })).code, 409);
  assert.equal(write, undefined);
  assert.equal((await request(handle, { cookie, action, body })).code, 200);
  assert.match(write[0], /DELETE FROM solana_market_settings/);
  assert.deepEqual(write[1], [`worm-featured:event:${body.id}`]);
});

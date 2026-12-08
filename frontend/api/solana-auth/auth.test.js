import assert from 'node:assert/strict';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import bs58 from 'bs58';
import { requireSolanaAdmin } from '../_lib/solana-admin.js';
import { createSessionToken, readSession } from '../_lib/session.js';
import { wormTournamentSessionScope } from '../_lib/worm-tournament-turnkey-auth.js';
import initOtp from './init-otp.js';
import logout from './logout.js';
import me from './me.js';
import verifyOtp from './verify-otp.js';

const origin = 'https://solana.example.test';
const host = new URL(origin).host;
const jwt = claims => `eyJhbGciOiJFUzI1NiJ9.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;

function keyPair() {
  const key = createECDH('prime256v1');
  key.generateKeys();
  return {
    apiPublicKey: key.getPublicKey('hex', 'compressed'),
    apiPrivateKey: key.getPrivateKey('hex').padStart(64, '0'),
  };
}

function fixture(t) {
  const accounts = ['operator', 'member'].map(username => ({
    email: `${username}@example.test`, username, suborgId: randomUUID(), sessionProfileId: randomUUID(),
    solanaAddress: bs58.encode(randomBytes(32)), ...keyPair(),
  }));
  const env = {
    SOLANA_AUTH_ORIGIN: origin,
    SOLANA_SESSION_SECRET: randomBytes(32).toString('hex'),
    SOLANA_ADMIN_EMAILS: accounts[0].email,
    WORM_TOURNAMENT_TURNKEY_TEST_ACCOUNTS: JSON.stringify(accounts),
  };
  for (const [name, value] of Object.entries(env)) {
    const previous = process.env[name];
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
    process.env[name] = value;
  }
  return { accounts, env };
}

async function send(handler, { method = 'POST', body, headers = {}, socket } = {}) {
  const request = {
    method, body, socket,
    headers: { host, origin, 'content-type': 'application/json', ...headers },
  };
  const responseHeaders = {};
  const res = {
    getHeader: name => responseHeaders[name.toLowerCase()],
    setHeader: (name, value) => (responseHeaders[name.toLowerCase()] = value),
    status: code => { res.code = code; return res; },
    json: value => (res.body = value),
  };
  const result = await handler(request, res);
  const cookies = [responseHeaders['set-cookie']].flat().filter(Boolean);
  return { status: res.code, body: res.body, cookies, result };
}

test('real Solana admin requires a valid scoped session and explicit enrolled email', async t => {
  const { accounts: [admin, member], env } = fixture(t);
  const adminToken = createSessionToken(admin, env);
  const cookie = `pronos_solana_session=${adminToken}`;
  const asAdmin = await send(requireSolanaAdmin, { method: 'GET', headers: { cookie, origin: undefined } });
  assert.equal(asAdmin.result.username, admin.username);
  assert.equal(asAdmin.result.sub, admin.suborgId);

  const adminMe = await send(me, { method: 'GET', headers: { cookie } });
  assert.deepEqual(adminMe.body, {
    authenticated: true, needsUsername: false, suborgId: admin.suborgId, email: admin.email,
    username: admin.username, solanaAddress: admin.solanaAddress, isAdmin: true,
  });
  const memberMe = await send(me, { method: 'GET', headers: { cookie: `pronos_solana_session=${createSessionToken(member, env)}` } });
  assert.equal(memberMe.body.isAdmin, false);
  const asMember = await send(requireSolanaAdmin, {
    method: 'GET', headers: { cookie: `pronos_solana_session=${createSessionToken(member, env)}` },
  });
  assert.equal(asMember.status, 403);

  for (const browserCookie of [
    `pronos_sol_recording_session=${adminToken}`,
    `pronos_session=${adminToken}`,
    `pronos_solana_session=X${adminToken}`,
  ]) {
    const unexpected = await send(requireSolanaAdmin, { method: 'GET', headers: { cookie: browserCookie } });
    assert.equal(unexpected.status, 401);
  }
  delete process.env.SOLANA_ADMIN_EMAILS;
  assert.equal((await send(requireSolanaAdmin, { method: 'GET', headers: { cookie } })).status, 403);
  const signedOut = await send(logout, { headers: { cookie } });
  assert.deepEqual(signedOut.body, { ok: true });
  assert.match(signedOut.cookies[0], /pronos_solana_session=; Path=\/solana; Max-Age=0; HttpOnly; SameSite=Strict; Secure/);
});

test('HTTP session only works on its explicitly configured loopback socket', t => {
  const { accounts: [account], env } = fixture(t);
  const loopbackOrigin = 'http://127.0.0.1:4173';
  const loopbackEnv = { ...env, SOLANA_AUTH_ORIGIN: loopbackOrigin };
  const cookie = `pronos_solana_session=${createSessionToken(account, loopbackEnv)}`;
  const req = {
    method: 'POST',
    headers: { host: '127.0.0.1:4173', origin: loopbackOrigin, cookie },
    socket: { localAddress: '127.0.0.1', remoteAddress: '127.0.0.1', localPort: 4173 },
  };
  assert.equal(readSession(req, null, loopbackEnv).sub, account.suborgId);
  for (const socket of [
    { ...req.socket, localPort: 4174 },
    { ...req.socket, remoteAddress: '192.0.2.23' },
    { ...req.socket, localAddress: '0.0.0.0' },
    undefined,
  ]) {
    assert.equal(readSession({ ...req, socket }, null, loopbackEnv), null);
  }
  assert.equal(readSession({ ...req, headers: { ...req.headers, origin: 'https://other.example.test' } }, null, loopbackEnv), null);
  assert.throws(() => createSessionToken(account, { ...env, SOLANA_AUTH_ORIGIN: 'http://solana.example.test:4173' }), /invalid_solana_session/);
});

test('OTP routes require the configured origin and eligibility before sending codes', async t => {
  const { accounts: [account] } = fixture(t);
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('ineligible requests must not call Turnkey'));
  const request = { body: { email: account.email } };
  for (const rejected of [
    { origin: 'https://other.example.test' },
    { origin: undefined },
    { host: 'other.example.test' },
  ]) {
    const response = await send(initOtp, { ...request, headers: rejected });
    assert.equal(response.status, 404);
  }
  const outsider = await send(initOtp, { body: { email: 'outsider@example.test' } });
  assert.deepEqual(outsider.body, { error: 'tournament_email_not_allowed' });
  assert.equal(outsider.status, 403);
  assert.equal(fetch.mock.callCount(), 0);
});

test('encrypted OTP binds email, organization, challenge and signer before creating a Solana session', async t => {
  const { accounts: [account] } = fixture(t);
  const publicKey = keyPair().apiPublicKey;
  const otpId = randomUUID();
  const claims = { id: randomUUID(), contact: account.email, public_key: publicKey };
  const verificationToken = jwt(claims);
  const scope = wormTournamentSessionScope(account.solanaAddress);
  const session = jwt({
    organization_id: account.suborgId, public_key: publicKey, session_profile_id: account.sessionProfileId, scope,
    exp: Math.floor(Date.now() / 1000) + 60,
  });
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    const endpointUrl = new URL(url);
    assert.equal(endpointUrl.origin, 'https://api.turnkey.com');
    const endpoint = endpointUrl.pathname.split('/').at(-1);
    calls.push(endpoint);
    const stamp = JSON.parse(Buffer.from(request.headers['X-Stamp'], 'base64url').toString());
    assert.equal(stamp.publicKey, account.apiPublicKey);
    const body = JSON.parse(request.body);
    assert.equal(body.organizationId, account.suborgId);
    const response = value => new Response(JSON.stringify(value));
    const activity = result => response({ activity: {
      status: 'ACTIVITY_STATUS_COMPLETED', type: body.type, organizationId: body.organizationId, result,
    } });
    switch (endpoint) {
      case 'init_otp':
        assert.equal(body.parameters.contact, account.email);
        return activity({ initOtpResultV2: { otpId, otpEncryptionTargetBundle: 'provider-otp-target' } });
      case 'verify_otp':
        assert.equal(body.parameters.encryptedOtpBundle, 'browser-ciphertext');
        return activity({ verifyOtpResult: { verificationToken } });
      case 'get_session_profile':
        assert.equal(body.sessionProfileId, account.sessionProfileId);
        return response({ sessionProfile: { sessionProfileId: account.sessionProfileId, scope } });
      case 'otp_login':
        assert.equal(body.parameters.invalidateExisting, false);
        assert.equal(body.parameters.publicKey, publicKey);
        assert.equal(body.parameters.sessionProfileId, account.sessionProfileId);
        return activity({ otpLoginResult: { session } });
      default:
        assert.fail(`unexpected endpoint: ${endpoint}`);
    }
  });

  const init = await send(initOtp, { body: { email: account.email } });
  assert.equal(init.status, 200);
  assert.match(init.cookies[0], /Path=\/solana\/api\/solana-auth\/verify-otp;.*HttpOnly; SameSite=Strict; Secure/);
  const challenge = { email: account.email, suborgId: account.suborgId, otpId, publicKey };
  const encrypted = { ...challenge, encryptedOtpBundle: 'browser-ciphertext' };
  const initCookie = init.cookies[0].split(';')[0];
  assert.equal((await send(verifyOtp, { body: { ...challenge, code: '123456' } })).status, 400);
  assert.equal((await send(verifyOtp, { body: { ...encrypted, otpId: 'other' }, headers: { cookie: initCookie } })).status, 403);
  assert.deepEqual(calls, ['init_otp']);

  const verify = await send(verifyOtp, { body: encrypted, headers: { cookie: initCookie } });
  assert.deepEqual(verify.body, { verificationToken });
  const verifiedCookie = verify.cookies[0].split(';')[0];
  const clientSignature = {
    scheme: 'CLIENT_SIGNATURE_SCHEME_API_P256', publicKey,
    message: JSON.stringify({ login: { publicKey }, tokenId: claims.id, type: 'USAGE_TYPE_LOGIN' }),
    signature: '1'.repeat(128),
  };
  const complete = { ...challenge, verificationToken, clientSignature };
  const wrongStage = await send(verifyOtp, { body: complete, headers: { cookie: initCookie } });
  assert.equal(wrongStage.status, 403);
  assert.deepEqual(calls, ['init_otp', 'verify_otp']);

  const login = await send(verifyOtp, { body: complete, headers: { cookie: verifiedCookie } });
  assert.equal(login.status, 200);
  assert.deepEqual(login.body, {
    ok: true, needsUsername: false, suborgId: account.suborgId, email: account.email, username: account.username,
    solanaAddress: account.solanaAddress, isAdmin: true, session,
  });
  assert.match(login.cookies[0], /^pronos_solana_session=.+; Path=\/solana; Max-Age=\d+; HttpOnly; SameSite=Strict; Secure$/);
  assert.match(login.cookies[1], /Max-Age=0/);
  const authenticated = await send(me, { method: 'GET', headers: { cookie: login.cookies[0].split(';')[0] } });
  assert.equal(authenticated.body.authenticated, true);
  assert.deepEqual(calls, ['init_otp', 'verify_otp', 'get_session_profile', 'otp_login']);
});

import { createHmac, timingSafeEqual } from 'node:crypto';
import bs58 from 'bs58';
import { WORM_SOLANA_PROGRAM_ID } from '../../shared/worm-solana-demo.js';
import { appendResponseCookie, readCookie } from './response-cookies.js';

const OTP_COOKIE = 'pronos_worm_tournament_otp';
export const WORM_TOURNAMENT_PATH = '/solana';
const OTP_COOKIE_PATH = `${WORM_TOURNAMENT_PATH}/api/solana-auth/verify-otp`;
const OTP_CHALLENGE_SECONDS = 10 * 60;
const EMAIL_RE = /^(?=.{1,254}$)(?=.{1,64}@)[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DISTINCT_ACCOUNT_FIELDS = ['email', 'suborgId', 'solanaAddress', 'apiPublicKey', 'apiPrivateKey'];

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isValidSolanaEmail(value) {
  return EMAIL_RE.test(normalizeEmail(value));
}

export function solanaAuthOrigin(env = process.env) {
  try {
    const url = new URL(env.SOLANA_AUTH_ORIGIN);
    const loopback = url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port;
    if ((url.protocol === 'https:' || loopback) && url.pathname === '/'
      && !url.search && !url.hash && !url.username && !url.password) {
      return url.origin;
    }
  } catch {
    // Missing or malformed configuration leaves hosted auth disabled.
  }
  return null;
}

export function solanaAuthRequestOrigin(req, env = process.env) {
  const origin = solanaAuthOrigin(env);
  if (!origin) return null;
  const url = new URL(origin);
  if (req.headers?.host !== url.host) return null;
  if (url.protocol === 'http:' && (req.socket?.remoteAddress !== '127.0.0.1'
    || req.socket?.localAddress !== '127.0.0.1' || req.socket?.localPort !== Number(url.port))) return null;
  const supplied = req.headers?.origin;
  return supplied === origin || (req.method === 'GET' && supplied === undefined) ? origin : null;
}

export function solanaAuthSecureCookie(env = process.env) {
  return solanaAuthOrigin(env)?.startsWith('http:') ? '' : '; Secure';
}

export function solanaSessionSecret(env = process.env) {
  const secret = env.SOLANA_SESSION_SECRET;
  return typeof secret === 'string' && secret.trim().length >= 32 ? secret : null;
}

export function acceptSolanaAuthRequest(req, res, method, env = process.env) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== method) {
    res.setHeader('Allow', method);
    res.status(405).json({ error: 'method_not_allowed' });
    return false;
  }
  if (!solanaAuthRequestOrigin(req, env)) {
    res.status(404).json({ error: 'solana_auth_unavailable' });
    return false;
  }
  return true;
}

export function solanaAuthJsonBody(req, res) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers?.['content-type'] ?? '')) {
    res.status(415).json({ error: 'invalid_input' });
    return null;
  }
  const raw = req.body;
  if (typeof raw === 'string' && raw.length > 12_288) {
    res.status(413).json({ error: 'invalid_input' });
    return null;
  }
  let body;
  try { body = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { body = null; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ error: 'invalid_input' });
    return null;
  }
  return body;
}

function isSolanaAddress(address) {
  return typeof address === 'string' && SOLANA_ADDRESS_RE.test(address) && bs58.decode(address).length === 32;
}

export function wormTournamentSessionScope(solanaAddress) {
  if (!isSolanaAddress(solanaAddress)) throw new Error('invalid_solana_address');
  return [
    "activity.type == 'ACTIVITY_TYPE_SIGN_TRANSACTION_V2'",
    "activity.params.type == 'TRANSACTION_TYPE_SOLANA'",
    `wallet_account.address == '${solanaAddress}'`,
    "solana.tx.version == 'LEGACY'",
    "solana.tx.instructions.count() == 1",
    `solana.tx.program_keys.all(program, program == '${WORM_SOLANA_PROGRAM_ID}')`,
  ].join(' && ');
}

function configuredAccounts(env) {
  if (!solanaAuthOrigin(env) || !solanaSessionSecret(env)) return null;
  const serialized = env.WORM_TOURNAMENT_TURNKEY_TEST_ACCOUNTS;
  let entries;
  try {
    entries = JSON.parse(serialized);
  } catch {
    return null;
  }
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > 20) return null;
  const accounts = entries.map(entry => ({
    email: normalizeEmail(entry?.email),
    suborgId: String(entry?.suborgId ?? '').toLowerCase(),
    username: typeof entry?.username === 'string' && /^[a-z0-9._-]{1,39}$/i.test(entry.username)
      ? entry.username
      : normalizeEmail(entry?.email).split('@')[0],
    solanaAddress: typeof entry?.solanaAddress === 'string' ? entry.solanaAddress : '',
    sessionProfileId: typeof entry?.sessionProfileId === 'string' ? entry.sessionProfileId.toLowerCase() : '',
    apiPublicKey: String(entry?.apiPublicKey ?? '').toLowerCase(),
    apiPrivateKey: String(entry?.apiPrivateKey ?? '').toLowerCase(),
  }));
  if (accounts.some(account => !EMAIL_RE.test(account.email)
    || !UUID_RE.test(account.suborgId) || !UUID_RE.test(account.sessionProfileId)
    || !isSolanaAddress(account.solanaAddress)
    || !/^0[23][0-9a-f]{64}$/.test(account.apiPublicKey)
    || !/^[0-9a-f]{64}$/.test(account.apiPrivateKey))) return null;
  for (const field of DISTINCT_ACCOUNT_FIELDS) {
    if (new Set(accounts.map(account => account[field])).size !== accounts.length) return null;
  }
  return accounts;
}

export function resolveWormTournamentAccount(email, env = process.env) {
  const accounts = configuredAccounts(env);
  if (!accounts) return { status: 503, error: 'tournament_login_unavailable' };
  const account = accounts.find(entry => entry.email === normalizeEmail(email));
  return account ? { account } : { status: 403, error: 'tournament_email_not_allowed' };
}

export function isWormTournamentSessionAllowed({ email, sub }, env = process.env) {
  return typeof sub === 'string' && resolveWormTournamentAccount(email, env).account?.suborgId === sub;
}

function otpSignature({ email, suborgId, otpId, publicKey, verificationToken }, expiresAt, env) {
  return createHmac('sha256', solanaSessionSecret(env))
    .update(JSON.stringify(['pronos.solana.otp', solanaAuthOrigin(env), email, suborgId, otpId, publicKey, verificationToken, expiresAt]))
    .digest('base64url');
}

function setOtpCookie(res, value, maxAge, env) {
  appendResponseCookie(res, `${OTP_COOKIE}=${value}; Path=${OTP_COOKIE_PATH}; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${solanaAuthSecureCookie(env)}`);
}

export function bindWormTournamentOtp(res, challenge, { env = process.env, now = Date.now() } = {}) {
  const lifetime = challenge.verificationToken ? 180 : OTP_CHALLENGE_SECONDS;
  const expiresAt = Math.floor(now / 1000) + lifetime;
  const signature = otpSignature(challenge, expiresAt, env);
  setOtpCookie(res, `${expiresAt}.${signature}`, lifetime, env);
}

export function verifyWormTournamentOtpBinding(req, challenge, { env = process.env, now = Date.now() } = {}) {
  const value = readCookie(req.headers, OTP_COOKIE);
  const match = /^(\d{10})\.([A-Za-z0-9_-]{43})$/.exec(value ?? '');
  if (!match || !solanaSessionSecret(env)) return false;
  const expiresAt = Number(match[1]);
  if (expiresAt <= Math.floor(now / 1000)) return false;
  const expected = otpSignature(challenge, expiresAt, env);
  return timingSafeEqual(Buffer.from(match[2]), Buffer.from(expected));
}

export function clearWormTournamentOtp(res, env = process.env) {
  setOtpCookie(res, '', 0, env);
}

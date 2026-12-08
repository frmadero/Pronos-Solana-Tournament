import { createHmac, timingSafeEqual } from 'node:crypto';
import { appendResponseCookie, readCookie } from './response-cookies.js';
import {
  isWormTournamentSessionAllowed,
  solanaAuthOrigin,
  solanaAuthRequestOrigin,
  solanaAuthSecureCookie,
  solanaSessionSecret,
  WORM_TOURNAMENT_PATH,
} from './worm-tournament-turnkey-auth.js';

export const WORM_TOURNAMENT_SESSION_AUDIENCE = 'pronos.solana.devnet';
const SESSION_COOKIE = 'pronos_solana_session';
const SESSION_SECONDS = 3600;

function sign(payload, secret, origin) {
  return createHmac('sha256', secret)
    .update(JSON.stringify([WORM_TOURNAMENT_SESSION_AUDIENCE, origin, payload]))
    .digest('base64url');
}

export function createSessionToken({ suborgId, email, expiresAt }, env = process.env) {
  const secret = solanaSessionSecret(env);
  const origin = solanaAuthOrigin(env);
  const iat = Math.floor(Date.now() / 1000);
  const exp = Math.min(expiresAt ?? iat + SESSION_SECONDS, iat + SESSION_SECONDS);
  if (!secret || !origin || !Number.isInteger(exp) || exp <= iat
    || !isWormTournamentSessionAllowed({ email, sub: suborgId }, env)) {
    throw new Error('invalid_solana_session');
  }
  const payload = Buffer.from(JSON.stringify({
    sub: suborgId, email, aud: WORM_TOURNAMENT_SESSION_AUDIENCE, iat, exp,
  })).toString('base64url');
  return `${payload}.${sign(payload, secret, origin)}`;
}

function verifySessionToken(token, env) {
  const secret = solanaSessionSecret(env);
  const origin = solanaAuthOrigin(env);
  const match = /^([A-Za-z0-9_-]{1,2048})\.([A-Za-z0-9_-]{43})$/.exec(token ?? '');
  if (!secret || !origin || !match) return null;
  const [, payload, signature] = match;
  const expected = sign(payload, secret, origin);
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (claims.aud !== WORM_TOURNAMENT_SESSION_AUDIENCE
      || !Number.isInteger(claims.iat) || claims.iat > now || !Number.isInteger(claims.exp)
      || claims.exp <= now || claims.exp - claims.iat > SESSION_SECONDS
      || !isWormTournamentSessionAllowed(claims, env)) return null;
    return claims;
  } catch {
    return null;
  }
}

export function readSession(req, _res, env = process.env) {
  if (!solanaAuthRequestOrigin(req, env)) return null;
  return verifySessionToken(readCookie(req.headers, SESSION_COOKIE), env);
}

export function setSessionCookie(res, token, maxAge = SESSION_SECONDS, env = process.env) {
  appendResponseCookie(res, `${SESSION_COOKIE}=${token}; Path=${WORM_TOURNAMENT_PATH}; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${solanaAuthSecureCookie(env)}`);
}

export function clearSessionCookie(res, env = process.env) {
  setSessionCookie(res, '', 0, env);
}

/**
 * Access gate for the video-recording demo page (/points/video).
 *
 * Same signed-cookie design as mvp-access-gate.js, with its own cookie name
 * and password so unlocking one surface never unlocks the other. The shared
 * primitives (constant-time compare, cookie reader) are imported from there
 * rather than duplicated.
 *
 * Configure VIDEO_ACCESS_PASSWORD to enable this access gate.
 *
 * Matching is case-insensitive — the videographer types this by hand, and a
 * capslock slip shouldn't stall a shoot.
 */
import crypto from 'crypto';
import { readCookie, safeEqual } from './mvp-access-gate.js';

export const VIDEO_ACCESS_COOKIE_NAME = 'pronos_video_access';
export const VIDEO_ACCESS_COOKIE_TTL_SECONDS = 30 * 24 * 60 * 60;

export function configuredVideoAccessPassword(env = process.env) {
  return env.VIDEO_ACCESS_PASSWORD?.trim() || null;
}

export function videoAccessSigningSecret(env = process.env) {
  return env.VIDEO_ACCESS_SECRET
    || env.CLOB_SESSION_SECRET
    || configuredVideoAccessPassword(env);
}

export function signVideoAccessExpiry(exp, env = process.env) {
  return crypto
    .createHmac('sha256', videoAccessSigningSecret(env))
    .update(String(exp))
    .digest('base64url');
}

export function readVideoAccessCookie(headers = {}) {
  return readCookie(headers, VIDEO_ACCESS_COOKIE_NAME);
}

export function verifyVideoAccessCookie(value, { env = process.env, now = Date.now() } = {}) {
  if (!value || !configuredVideoAccessPassword(env)) return false;
  const [expRaw, sig] = String(value).split('.');
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(now / 1000)) return false;
  return safeEqual(sig, signVideoAccessExpiry(expRaw, env));
}

export function buildVideoAccessCookie({ headers = {}, env = process.env, now = Date.now() } = {}) {
  const exp = Math.floor(now / 1000) + VIDEO_ACCESS_COOKIE_TTL_SECONDS;
  const value = `${exp}.${signVideoAccessExpiry(exp, env)}`;
  const secure = headers['x-forwarded-proto'] === 'https' || env.VERCEL === '1';
  const parts = [
    `${VIDEO_ACCESS_COOKIE_NAME}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${VIDEO_ACCESS_COOKIE_TTL_SECONDS}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function verifyVideoAccessPassword(candidate, env = process.env) {
  const password = configuredVideoAccessPassword(env);
  if (!password) {
    return { ok: false, status: 500, error: 'password_not_configured' };
  }
  const expected = password.toUpperCase();
  const given = String(candidate || '').trim().toUpperCase();
  if (!safeEqual(given, expected)) {
    return { ok: false, status: 401, error: 'Contraseña incorrecta' };
  }
  return { ok: true, status: 200 };
}

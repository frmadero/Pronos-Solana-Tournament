const ABSOLUTE_OR_SPECIAL_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

export function pointsPublicAssetSrc(src) {
  const raw = String(src || '').trim();
  if (!raw) return '';
  if (ABSOLUTE_OR_SPECIAL_URL.test(raw)) return raw;
  if (!raw.startsWith('/')) return raw;

  const base = '/solana/';
  if (raw === base.slice(0, -1) || raw.startsWith(base)) return raw;
  if (/^\/(?:api|css)\//.test(raw)) return `${base.slice(0, -1)}${raw}`;

  return `${base}${raw.replace(/^\/+/, '')}`;
}

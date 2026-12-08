function allowedOrigins() {
  const fromEnv = (process.env.API_ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  return fromEnv;
}

function isSameOriginAsRequest(req, origin) {
  if (!origin) return false;
  const host = req.headers.host;
  if (!host) return false;
  const proto = req.socket?.encrypted ? 'https' : 'http';
  return origin === `${proto}://${host}`;
}

export function applyCors(req, res, {
  methods = 'GET, POST, OPTIONS',
  headers = 'Content-Type, Authorization, X-Pronos-Device-Id',
  credentials = false,
  enforceSameOriginForStateChanging = true,
} = {}) {
  const origin = req.headers.origin;
  const sameOrigin = isSameOriginAsRequest(req, origin);
  const allowed = origin && (allowedOrigins().includes(origin) || sameOrigin);

  res.setHeader('Vary', 'Origin');
  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    if (credentials) res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', headers);

  if (req.method === 'OPTIONS') {
    if (origin && !allowed) return res.status(403).end();
    return res.status(200).end();
  }

  // Reject browser writes from origins outside the app and its explicit allowlist.
  if (
    enforceSameOriginForStateChanging
    && req.method !== 'GET'
    && req.method !== 'HEAD'
    && origin
    && !allowed
  ) {
    res.status(403).json({ error: 'cross_origin_state_change' });
    return res;
  }

  return null;
}

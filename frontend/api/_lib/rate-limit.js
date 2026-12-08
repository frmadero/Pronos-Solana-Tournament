const buckets = new Map();

export function rateLimit(_req, res, {
  key,
  limit,
  windowMs,
} = {}) {
  if (!key || !limit || !windowMs) return false;

  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    // Clear expired buckets when the in-memory table grows.
    if (buckets.size > 5_000) sweep(now);
    return false;
  }

  if (bucket.count >= limit) {
    const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', '0');
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));
    res.status(429).json({ error: 'Too many requests', retryAfter: retryAfterSec });
    return true;
  }

  bucket.count += 1;
  res.setHeader('X-RateLimit-Limit', String(limit));
  res.setHeader('X-RateLimit-Remaining', String(limit - bucket.count));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));
  return false;
}

function sweep(now) {
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function clientIp(req) {
  return req.socket?.remoteAddress || 'unknown';
}

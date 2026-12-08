import { checkoutError } from './mxn-checkout-quote.js';

const BITSO = 'https://api.bitso.com/v3/ticker/?book=usd_mxn';
const MAX_RESPONSE = 1_048_576;

export async function publicJson(fetchImpl, url, body, { maxBytes = MAX_RESPONSE } = {}) {
  const options = { redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(4500) };
  if (body) Object.assign(options, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const response = await fetchImpl(url, options);
  if (!response.ok) throw checkoutError('market_data_unavailable');
  if (Number(response.headers.get('content-length')) > maxBytes || !response.body) {
    throw checkoutError('market_data_unavailable');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let json = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw checkoutError('market_data_unavailable');
    }
    json += decoder.decode(value, { stream: true });
  }
  return JSON.parse(json + decoder.decode());
}

export async function readMxnRate(fetchImpl = globalThis.fetch) {
  const ticker = await publicJson(fetchImpl, BITSO);
  if (ticker?.success !== true || ticker.payload?.book !== 'usd_mxn') throw checkoutError('invalid_fx');
  const { bid, ask, created_at: createdAt } = ticker.payload;
  const timeMs = Date.parse(createdAt);
  if (!Number.isSafeInteger(timeMs)) throw checkoutError('invalid_fx');
  return { bid, ask, timeMs };
}

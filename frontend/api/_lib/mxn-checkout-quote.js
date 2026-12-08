// Exact arithmetic for a read-only MXN quote over displayed levels.
export const TICKETS_MXN = [100, 300, 1000];
export const FEE_CAP_BPS = 500;
export const FX_TTL_MS = 120_000;

const UNIT = 1_000_000n;

export function checkoutError(code) {
  return Object.assign(new Error(code), { code });
}

export function units(value, code, { max = UNIT * 1_000_000_000_000n, zero = false } = {}) {
  const string = typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
  const raw = typeof string === 'string' && string.length <= 40
    ? string.replace(/(\.\d{6})0+$/, '$1') : string;
  if (typeof raw !== 'string' || !/^(?:0|[1-9]\d{0,12})(?:\.\d{1,6})?$/.test(raw)) throw checkoutError(code);
  const [whole, fraction = ''] = raw.split('.');
  const amount = BigInt(whole) * UNIT + BigInt(fraction.padEnd(6, '0'));
  if (amount > max || (!zero && !amount)) throw checkoutError(code);
  return amount;
}

import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { SOLANA_RECORDING_FUNDING, SOLANA_RECORDING_PURCHASE_MAX_MINOR } from '../shared/worm-solana-demo.js';
import { appendResponseCookie, readCookie } from './_lib/response-cookies.js';
import { wormContractIsOpen } from './_lib/worm-contest.js';

const COOKIE = 'pronos_sol_recording';
const SESSION_SECONDS = 8 * 60 * 60;
// Fixed reference rate for the offline funding and withdrawal walkthrough.
const REFERENCE_FX = Object.freeze({ mxnPerUsdc: '19.6500', source: 'reference' });
const PRICE_BPS_SCALE = 10_000;
const POSITION_LIMIT = 6;
const WITHDRAWAL_AMOUNTS_MINOR = [10_000, 20_000];
const ACTION_FIELDS = {
  approve_wallet: [],
  logout: [],
  reset: [],
  add_demo_funds: ['amountMinor'],
  trade_buy: ['marketId', 'side', 'amountMinor', 'priceBps'],
  trade_sell: ['marketId', 'side', 'sharesMinor', 'priceBps'],
  withdraw_spei: ['amountMinor'],
};

function isSolanaRequest(req, origin) {
  if (typeof req.headers.referer !== 'string') return false;
  try {
    const source = new URL(req.headers.referer);
    return source.origin === origin && (source.pathname === '/solana' || source.pathname.startsWith('/solana/'));
  } catch {
    return false;
  }
}

function signature(payload, secret, origin) {
  return createHmac('sha256', secret).update(`solana-recording/v1:${origin}:${payload}`).digest();
}

function sessionCookie(req, secret, origin) {
  const value = readCookie(req.headers, COOKIE);
  const match = /^([\w-]{1,2048})\.([\w-]{43})$/.exec(value ?? '');
  if (!match) return null;
  const [, payload, given] = match;
  const actual = Buffer.from(given, 'base64url');
  if (actual.length !== 32 || !timingSafeEqual(actual, signature(payload, secret, origin))) return null;
  try {
    const state = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return state.exp > Date.now() ? state : null;
  } catch {
    return null;
  }
}

function sendSession(res, state, { secret, markets }, origin, writeCookie = false) {
  if (writeCookie) {
    const payload = state ? Buffer.from(JSON.stringify(state)).toString('base64url') : '';
    const value = state ? `${payload}.${signature(payload, secret, origin).toString('base64url')}` : '';
    const maxAge = state ? Math.max(0, Math.ceil((state.exp - Date.now()) / 1000)) : 0;
    appendResponseCookie(res, `${COOKIE}=${value}; Path=/solana; Max-Age=${maxAge}; HttpOnly; SameSite=Strict`);
  }
  const session = state && {
    role: state.role, email: state.email, balanceMinor: state.balanceMinor, walletApproved: state.walletApproved,
    funded: state.funded, withdrawal: state.withdrawal ?? null, lastTrade: state.lastTrade,
    deposit: state.deposit ?? null, fx: state.fx ?? null,
    usdcBalance: state.fx ? usdc(state.balanceMinor, state.fx.mxnPerUsdc) : null,
    positions: state.positions.map(position => {
      const market = markets.get(position.marketId);
      return { ...position, title: market?.translations?.es?.title || market?.title || position.marketId };
    }),
  };
  return res.status(200).json({ enabled: true, session });
}

function fail(res, status, error) {
  return res.status(status).json({ error });
}

function resetState(role, email, exp) {
  return {
    role, email, exp, balanceMinor: 0, walletApproved: false, funded: false,
    withdrawal: null, lastTrade: null, positions: [],
  };
}

function multiplyDivideFloor(value, multiplier, divisor) {
  return Number(BigInt(value) * BigInt(multiplier) / BigInt(divisor));
}

function buyPosition(res, state, input, config, origin) {
  const { marketId, side, amountMinor, priceBps } = input;
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 1 || amountMinor > SOLANA_RECORDING_PURCHASE_MAX_MINOR) {
    return fail(res, 400, 'recording_invalid_amount');
  }
  if (amountMinor > state.balanceMinor) return fail(res, 409, 'recording_insufficient_demo_funds');

  const index = state.positions.findIndex(position => position.marketId === marketId && position.side === side);
  if (index < 0 && state.positions.length >= POSITION_LIMIT) return fail(res, 409, 'recording_position_limit');
  const sharesMinor = multiplyDivideFloor(amountMinor, PRICE_BPS_SCALE, priceBps);
  const current = state.positions[index];
  const position = {
    marketId, side, sharesMinor: (current?.sharesMinor ?? 0) + sharesMinor,
    costMinor: (current?.costMinor ?? 0) + amountMinor,
  };
  if (!Number.isSafeInteger(position.sharesMinor) || !Number.isSafeInteger(position.costMinor)) {
    return fail(res, 400, 'recording_invalid_amount');
  }
  const positions = [...state.positions];
  positions[index < 0 ? positions.length : index] = position;
  const lastTrade = { marketId, side, kind: 'buy', amountMinor, sharesMinor, priceBps };
  return sendSession(res, { ...state, balanceMinor: state.balanceMinor - amountMinor, positions, lastTrade }, config, origin, true);
}

function sellPosition(res, state, input, config, origin) {
  const { marketId, side, sharesMinor, priceBps } = input;
  if (!Number.isSafeInteger(sharesMinor) || sharesMinor < 1) return fail(res, 400, 'recording_invalid_amount');
  const index = state.positions.findIndex(position => position.marketId === marketId && position.side === side);
  const current = state.positions[index];
  if (!current || sharesMinor > current.sharesMinor) return fail(res, 409, 'recording_insufficient_shares');
  const amountMinor = multiplyDivideFloor(sharesMinor, priceBps, PRICE_BPS_SCALE);
  const balanceMinor = state.balanceMinor + amountMinor;
  if (!Number.isSafeInteger(balanceMinor)) return fail(res, 400, 'recording_invalid_amount');

  const positions = [...state.positions];
  if (sharesMinor === current.sharesMinor) {
    positions.splice(index, 1);
  } else {
    const soldCostMinor = multiplyDivideFloor(current.costMinor, sharesMinor, current.sharesMinor);
    positions[index] = { ...current, sharesMinor: current.sharesMinor - sharesMinor, costMinor: current.costMinor - soldCostMinor };
  }
  const lastTrade = { marketId, side, kind: 'sell', amountMinor, sharesMinor, priceBps };
  return sendSession(res, { ...state, balanceMinor, positions, lastTrade }, config, origin, true);
}

function tradeMarket(res, state, input, config, origin) {
  const { action, marketId, side, priceBps } = input;
  if (!state.walletApproved) return fail(res, 409, 'recording_wallet_approval_required');
  if (!['yes', 'no'].includes(side) || !Number.isInteger(priceBps) || priceBps < 1 || priceBps >= PRICE_BPS_SCALE) {
    return fail(res, 400, 'recording_invalid_amount');
  }
  if (!wormContractIsOpen(config.markets.get(marketId), Date.now())) return fail(res, 409, 'recording_market_unavailable');
  return action === 'trade_buy' ? buyPosition(res, state, input, config, origin) : sellPosition(res, state, input, config, origin);
}

function usdc(amountMinor, mxnPerUsdc) {
  return (amountMinor / 100 / Number(mxnPerUsdc)).toFixed(2);
}

function deposit(res, state, amountMinor, config, origin) {
  const fx = REFERENCE_FX;
  const next = { ...state, balanceMinor: amountMinor, funded: true, fx,
    deposit: { amountMinor, usdc: usdc(amountMinor, fx.mxnPerUsdc) } };
  return sendSession(res, next, config, origin, true);
}

function withdrawSpei(res, state, amountMinor, config, origin) {
  if (!WITHDRAWAL_AMOUNTS_MINOR.includes(amountMinor)) return fail(res, 400, 'recording_invalid_withdrawal_amount');
  if (!state.walletApproved) return fail(res, 409, 'recording_wallet_approval_required');
  if (state.withdrawal) return fail(res, 409, 'recording_withdrawal_completed');
  if (amountMinor > state.balanceMinor) return fail(res, 409, 'recording_insufficient_demo_funds');
  const fx = state.fx ?? REFERENCE_FX;
  const withdrawal = { id: `sim-spei-${randomUUID()}`, amountMinor, usdc: usdc(amountMinor, fx.mxnPerUsdc), fx };
  return sendSession(res, { ...state, balanceMinor: state.balanceMinor - amountMinor, withdrawal }, config, origin, true);
}

export function createJudgeRecordingSession(markets) {
  const config = { secret: randomBytes(32), markets: new Map(markets.map(market => [market.id, market])) };
  return (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const host = req.headers.host ?? '';
    const origin = `http://${host}`;
    if (req.socket.remoteAddress !== '127.0.0.1' || !/^127\.0\.0\.1:[0-9]{1,5}$/.test(host)
      || !isSolanaRequest(req, origin)) return fail(res, 404, 'recording_unavailable');
    return runRecordingSession(req, res, origin, config);
  };
}

function runRecordingSession(req, res, origin, config) {
  const state = sessionCookie(req, config.secret, origin);
  if (req.method === 'GET') return sendSession(res, state, config, origin);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return fail(res, 405, 'recording_method_not_allowed');
  }
  if (req.headers.origin !== origin || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    return fail(res, 403, 'recording_cross_origin');
  }
  let body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.action !== 'string') {
    return fail(res, 400, 'recording_invalid_input');
  }
  const { action } = body;
  if (action === 'login') {
    if (Object.keys(body).length !== 1) return fail(res, 400, 'recording_invalid_input');
    const sample = resetState('admin', 'judge@example.com', Date.now() + SESSION_SECONDS * 1000);
    return sendSession(res, sample, config, origin, true);
  }
  if (action === 'add_demo_funds' && !Object.hasOwn(body, 'amountMinor')) {
    body = { ...body, amountMinor: SOLANA_RECORDING_FUNDING.defaultMinor };
  }
  if (!Object.hasOwn(ACTION_FIELDS, action) || Object.keys(body).length !== ACTION_FIELDS[action].length + 1
    || !ACTION_FIELDS[action].every(field => Object.hasOwn(body, field))) {
    return fail(res, 400, 'recording_invalid_input');
  }
  if (action === 'logout') return sendSession(res, null, config, origin, true);
  if (!state) return fail(res, 401, 'recording_login_required');

  switch (action) {
    case 'approve_wallet':
      return sendSession(res, { ...state, walletApproved: true }, config, origin, true);
    case 'reset':
      return sendSession(res, resetState(state.role, state.email, state.exp), config, origin, true);
    case 'add_demo_funds': {
      if (!state.walletApproved) return fail(res, 409, 'recording_wallet_approval_required');
      if (state.withdrawal) return fail(res, 409, 'recording_withdrawal_completed');
      if (state.funded) return fail(res, 409, 'recording_funding_completed');
      const { amountMinor } = body;
      if (!Number.isSafeInteger(amountMinor) || amountMinor < SOLANA_RECORDING_FUNDING.minMinor
        || amountMinor > SOLANA_RECORDING_FUNDING.maxMinor) {
        return fail(res, 400, 'recording_invalid_funding_amount');
      }
      return deposit(res, state, amountMinor, config, origin);
    }
    case 'trade_buy':
    case 'trade_sell':
      return tradeMarket(res, state, body, config, origin);
    case 'withdraw_spei':
      return withdrawSpei(res, state, body.amountMinor, config, origin);
    default:
      return fail(res, 400, 'recording_invalid_input');
  }
}

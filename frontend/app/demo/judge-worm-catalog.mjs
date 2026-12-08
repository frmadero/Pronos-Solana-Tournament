import snapshot from '../../api/_lib/worm-tournament-catalog.data.json' with { type: 'json' };
import reviewedCopy from '../../api/_lib/worm-tournament-spanish.json' with { type: 'json' };
import referenceCopy from '../../api/_lib/worm-tournament-spanish-reference.json' with { type: 'json' };
import { createWormTournamentCatalog } from '../../api/_lib/worm-tournament-catalog.js';
import { createWormTranslator } from '../../api/_lib/worm-translation.js';
import { orderWormMarketsByContest } from '../../api/_lib/worm-contest.js';
import { WORM_HISTORY_RANGES } from '../../shared/worm-history.js';
import { WORM_SOLANA_DEMO } from '../../shared/worm-solana-demo.js';

const DAY = 86_400_000;
const CAPTURED_AT = Date.parse(snapshot.capturedAt);
const SOL_40_MARKET = 'Cij9jqo6hJA6DfViZgaRd9iQ3pTHBy737pAgBqTaFfFW';
const LIST_VIEWS = ['markets', 'resolved_markets', 'sports_events', 'weather_events'];
const META = { source: 'worm', readOnly: true, judgeDemo: true };
const localize = createWormTranslator({ env: {}, reviewedCopy, referenceCopy,
  fetchImpl: () => { throw new Error('judge_catalog_online_request'); } });
const translatedRows = await localize(snapshot.markets, { detail: true });
const success = data => ({ status: 200, body: { ok: true, data } });
const failure = (status, error) => ({ status, body: { ok: false, error } });
const notFound = () => failure(404, 'market_not_found');

function prepareRow(row, now) {
  if (row.state !== 'open') return { ...row, totalVolume: demoVolume(row) };
  function ahead(value, minimumDays, fallbackDays) {
    const delay = Date.parse(value) - CAPTURED_AT;
    return new Date(now + (Number.isFinite(delay) ? Math.max(minimumDays * DAY, delay) : fallbackDays * DAY)).toISOString();
  }
  return {
    ...row, totalVolume: demoVolume(row),
    endAt: ahead(row.endAt ?? row.resolutionAt, 2, 14), resolutionAt: ahead(row.resolutionAt ?? row.endAt, 2, 14),
    ...(row.startAt && { startAt: ahead(row.startAt, 1, 1) }),
  };
}

// Worm's artwork is addressed by CDN URLs. Keep it in the source snapshot for
// league detection, and omit it in demo responses so the browser uses its local fallback.
function offlineRow(row) {
  return { ...row, ...META, logo: null, eventLogo: null, eventThumbnail: null };
}

function seed(id) {
  return Array.from(id).reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0, 0);
}

function band(row, outcome) {
  if (row.id === WORM_SOLANA_DEMO.marketId) return outcome === 'yes' ? [4_900, 5_200] : [4_750, 5_150];
  const recorded = Number(row.lastTradePrice ?? 0.5);
  const recordedYes = (Number.isFinite(recorded) ? recorded : 0.5) * 10_000;
  const center = outcome === 'yes' ? recordedYes : 10_000 - recordedYes + 25;
  const middle = Math.max(20, Math.min(9_980, Math.round(center)));
  const spread = Math.max(5, Math.min(150, Math.floor(Math.min(middle, 10_000 - middle) / 4)));
  return [middle - spread, middle + spread];
}

function book(row, outcome, depthLimit, observedAt) {
  const [bid, ask] = band(row, outcome);
  const bestBid = bid / 10_000;
  const bestAsk = ask / 10_000;
  return {
    ...META, marketId: row.id, outcome, observedAt, depthLimit, bestBid, bestAsk,
    bids: [{ price: bestBid, shares: 600 }], asks: [{ price: bestAsk, shares: 650 }],
  };
}

function history(row, range, now) {
  const { seconds, interval, intervalSeconds } = WORM_HISTORY_RANGES[range];
  const endTime = Math.floor(now / 1_000 / intervalSeconds) * intervalSeconds;
  const startTime = endTime - seconds;
  const latest = endTime - intervalSeconds;
  const stride = Math.ceil(seconds / intervalSeconds / 80) * intervalSeconds;
  const phase = seed(row.id) % 97;
  const series = ['yes', 'no'].map(key => {
    const [bid, ask] = band(row, key);
    const center = (bid + ask) / 200;
    const amplitude = Math.min(7, center * 0.8, (100 - center) * 0.8);
    const data = [];
    for (let t = startTime; t < latest; t += stride) {
      const step = (t - startTime) / stride + phase;
      const p = center + amplitude * (0.65 * Math.sin(step / 5) + 0.35 * Math.cos(step / 2));
      data.push({ t, p: Math.round(p * 100) / 100 });
    }
    data.push({ t: latest, p: center });
    return { key, derived: false, data };
  });
  return { ...META, marketId: row.id, range, interval, startTime, endTime, series };
}

function demoVolume(row) {
  if (row.id === WORM_SOLANA_DEMO.marketId) return 32_150;
  if (row.id === SOL_40_MARKET) return 13_900;
  return Number(row.totalVolume ?? 500 + seed(row.id) % 4_000);
}

function volume(id, row, observedAt) {
  return { id, totalVolume: row?.totalVolume ?? null, observedAt: row ? observedAt : null, stale: false };
}

function liquiditySnapshot(row, observedAt, now) {
  const { bestBid, bestAsk } = book(row, 'yes', 1, observedAt);
  const change = history(row, '24h', now).series[0].data;
  const difference = change.at(-1).p - change[0].p;
  return {
    ...META, marketId: row.id, quoteOutcome: 'yes', observedAt,
    price: { quality: 'ok', mid: (bestAsk + bestBid) / 2, spread: bestAsk - bestBid },
    liquidity: { sufficient: true, scope: 'worm', bandPoints: 5, bidUsdc: 600 * bestBid, askUsdc: 650 * bestAsk },
    movement: { change24hPoints: difference, change7dPoints: null, volume24hShares: 150 + seed(row.id) % 1_500 },
    sparkline: change,
  };
}

export function createJudgeWormCatalog(now = Date.now()) {
  const processStart = Date.now();
  const clock = () => now + (Date.now() - processStart);
  const rows = translatedRows.map(row => prepareRow(row, now));
  const markets = rows.map(offlineRow);
  const byId = new Map(markets.map(row => [row.id, row]));
  const byEvent = new Map();
  for (const row of markets) {
    if (!row.eventId) continue;
    if (!byEvent.has(row.eventId)) byEvent.set(row.eventId, []);
    byEvent.get(row.eventId).push(row);
  }
  const catalog = createWormTournamentCatalog({ snapshot: { ...snapshot, markets: rows }, now: clock });

  function event(eventId, children) {
    const sample = children.find(row => row.state === 'open') ?? children[0];
    const soccer = catalog.soccerCard(eventId);
    const active = children.filter(row => row.state === 'open');
    return {
      ...META, eventId, title: sample.eventTitle || sample.title, category: sample.category,
      localizedTitle: sample.translations?.es?.eventTitle, startAt: sample.startAt, startAtSource: sample.startAtSource,
      endAt: sample.endAt, sport: sample.sport, league: sample.league, markets: children, nextCursor: null,
      ...(soccer && { matchOutcomes: soccer.outcomes.map(outcome => ({ ...outcome, logo: null })) }),
      ...(active.length > 0 && { solanaDemo: { marketIds: active.map(row => row.id),
        ...(eventId === WORM_SOLANA_DEMO.eventId && { marketId: WORM_SOLANA_DEMO.marketId }) } }),
    };
  }

  function respond(params) {
    const query = Object.fromEntries(params);
    const { view, eventId, marketId, outcome, range = '24h' } = query;
    const row = byId.get(marketId);
    const children = byEvent.get(eventId);
    const currentTime = clock();
    const observedAt = new Date(currentTime).toISOString();
    if (LIST_VIEWS.includes(view)) {
      try {
        const page = catalog.list({ ...query, limit: Number(query.limit ?? 20),
          ...(query.resolutionAfter != null && { resolutionAfter: Number(query.resolutionAfter) }) });
        return success({ ...page, ...META, markets: page.markets.map(offlineRow),
          ...(page.archiveWinners && { archiveWinners: page.archiveWinners.map(offlineRow) }) });
      } catch (error) {
        if (error.code !== 'invalid_query') throw error;
        return failure(400, 'invalid_query');
      }
    }
    if ((marketId && !row) || (eventId && !children)) return notFound();

    switch (view) {
      case 'featured':
        return success({ ...META, pins: [{ kind: 'event', id: WORM_SOLANA_DEMO.eventId, linkToEvent: true }],
          markets: orderWormMarketsByContest(byEvent.get(WORM_SOLANA_DEMO.eventId).filter(item => item.state === 'open')).slice(0, 8) });
      case 'market':
        if (!row) return notFound();
        return success(row.state === 'open' ? { ...row, solanaDemo: { marketId: row.id } } : row);
      case 'event':
      case 'sports_event':
      case 'weather_event': {
        if (!children) return notFound();
        const category = { sports_event: 'sports', weather_event: 'weather' }[view];
        const selected = category ? children.filter(item => item.category === category && item.state === 'open') : children;
        return selected.length ? success(event(eventId, selected)) : notFound();
      }
      case 'ranked_event':
        return children ? success({ ...META, eventId,
          markets: orderWormMarketsByContest(children.filter(item => item.state === 'open')).slice(0, 8) }) : notFound();
      case 'sports_catalog':
        return success({ ...META, sports: snapshot.sports });
      case 'soccer_card': {
        const soccer = catalog.soccerCard(eventId);
        return success({ ...META, ...soccer, eventId, logo: null, priceSource: 'last_trade',
          outcomes: (soccer?.outcomes ?? []).map(item => ({ ...item, logo: null })) });
      }
      case 'history':
        if (!row) return notFound();
        return Object.hasOwn(WORM_HISTORY_RANGES, range) ? success(history(row, range, currentTime)) : failure(400, 'invalid_query');
      case 'book': {
        if (!row) return notFound();
        const depth = Number(query.depth ?? 1);
        if (!['yes', 'no'].includes(outcome) || !Number.isInteger(depth) || depth < 1 || depth > 100) return failure(400, 'invalid_query');
        return success(book(row, outcome, depth, observedAt));
      }
      case 'card_books': {
        const ids = query.marketIds?.split(',') ?? [];
        const books = ids.map(id => byId.get(id)).filter(Boolean).map(item => ({ marketId: item.id,
          outcomes: { yes: book(item, 'yes', 1, observedAt), no: book(item, 'no', 1, observedAt) } }));
        return success({ ...META, books });
      }
      case 'event_volumes': {
        if (!children) return notFound();
        const offset = Number(query.offset ?? 0);
        if (!Number.isSafeInteger(offset) || offset < 0 || offset >= children.length) return failure(400, 'invalid_query');
        const page = children.slice(offset, offset + 32);
        const nextOffset = offset + page.length;
        return success({ ...META, eventId, markets: page.map(item => volume(item.id, item, observedAt)),
          nextOffset: nextOffset < children.length ? nextOffset : null });
      }
      case 'market_volumes': {
        const ids = query.marketIds?.split(',') ?? [];
        return success({ ...META, markets: ids.map(id => volume(id, byId.get(id), observedAt)) });
      }
      case 'snapshot':
        return row ? success(liquiditySnapshot(row, observedAt, currentTime)) : notFound();
      case 'stream':
        return success({ ...META, onAir: { marketId: null }, markets: [], errors: [] });
      default:
        return failure(400, 'invalid_query');
    }
  }

  return { markets, respond };
}

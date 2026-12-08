import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLang, useT } from '@app/lib/i18n.js';
import { useIsMobile } from '@app/lib/useIsMobile.js';
import { orderPointsMarkets, resolvePointsMarketSort } from '@app/lib/pointsMarketOrdering.js';
import WormMarketCard from '../components/PointsMarketCard.jsx';
import PointsMarketSort from '../components/PointsMarketSort.jsx';
import { MarketGridSkeleton } from '../components/PointsSkeleton.jsx';
import WormCatalogPager from '../components/WormCatalogPager.jsx';
import WormEventCard from '../components/WormEventCard.jsx';
import WormHotCarousel from '../components/WormHotCarousel.jsx';
import WormWeatherCityCard from '../components/WormWeatherCityCard.jsx';
import { matchesMarketSearch, normalizeSearchText } from '../lib/marketSearch.js';
import { useWormCatalog, wormClient } from '../lib/useWormCatalog.js';
import { toWormPronosCard } from '../lib/wormDiscovery.js';
import { groupWormEventCards } from '../lib/wormEvents.js';
import { openWormTrendingMarkets, orderWormTrendingCards } from '../lib/wormTrending.js';
import { groupWormWeatherCards } from '../lib/wormWeatherCities.js';

function matchesWormSearch(market, query) {
  return matchesMarketSearch(market, query)
    || [market.eventTitle, market.locationLabel].some(value => normalizeSearchText(value).includes(query));
}

function prioritizeDistinctEvents(markets) {
  const events = new Map();
  const additionalMarkets = [];
  for (const market of markets) {
    const event = market.eventId ?? market.eventTitle ?? market.id;
    if (events.has(event)) additionalMarkets.push(market);
    else events.set(event, market);
  }
  return [...events.values(), ...additionalMarkets];
}

export default function PointsHome() {
  const lang = useLang();
  const t = useT();
  const mobile = useIsMobile();
  const [params] = useSearchParams();
  const [featured, setFeatured] = useState(null);
  const [now, setNow] = useState(Date.now);
  const query = (params.get('q') || '').trim().replace(/\s+/gu, ' ');
  const canSearch = query.length >= 2 && query.length <= 120;
  const sort = resolvePointsMarketSort(params.get('sort'));
  const curate = sort === 'trending' && !query;
  const catalog = useWormCatalog({ q: canSearch ? query : undefined, lang, limit: 64,
    sort: { volume: 'total_volume', closing: 'ending_soon', new: 'created' }[sort] });

  useEffect(() => {
    if (!curate) return undefined;
    const controller = new AbortController();
    const load = () => wormClient.featured({ signal: controller.signal, lang })
      .then(data => { if (!controller.signal.aborted) setFeatured(data); })
      .catch(() => { /* Keep the last featured list while the feed recovers. */ });
    load();
    const timer = window.setInterval(() => { if (!document.hidden) load(); }, 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [curate, lang]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(timer);
  }, []);

  const cards = useMemo(() => {
    const normalized = normalizeSearchText(query);
    const featuredMarkets = curate ? featured?.markets ?? [] : [];
    const markets = openWormTrendingMarkets(catalog.markets, featuredMarkets, now)
      .map(market => toWormPronosCard(market, { lang }))
      .filter(market => market && (!normalized || canSearch || matchesWormSearch(market, normalized)));
    const sorted = sort === 'trending' ? prioritizeDistinctEvents(markets) : orderPointsMarkets(markets, sort, now);
    const pins = curate ? featured?.pins ?? [] : [];
    const parentEventIds = new Set(pins.filter(pin => pin.kind === 'event' && pin.linkToEvent === true).map(pin => pin.id));
    const grouped = groupWormEventCards(groupWormWeatherCards(sorted, lang), { parentEventIds });
    return curate ? orderWormTrendingCards(grouped, sorted, pins) : grouped;
  }, [catalog.markets, featured, curate, sort, lang, canSearch, query, now]);

  return <main>
    {!query && <WormHotCarousel markets={catalog.markets} lang={lang} />}
    <section id="market" style={{ padding: mobile ? '20px 16px 48px' : '36px 48px 60px', maxWidth: 1280, margin: '0 auto' }}>
      <PointsMarketSort />
      {cards.length > 0 ? <div className="markets-grid">
        {cards.map(market => market.weatherCity ? <WormWeatherCityCard key={market.id} market={market} />
          : market.wormEventId ? <WormEventCard key={market.id} market={market} />
            : <WormMarketCard key={market.id} market={market} />)}
      </div> : catalog.pending ? <MarketGridSkeleton count={6} /> : <p style={{ textAlign: 'center', padding: 40 }}>
        {catalog.error ? t('points.home.loadError') : query ? t('points.home.emptySearch', { q: query }) : t('points.home.empty')}
      </p>}
      <WormCatalogPager key={params.toString()} catalogs={[catalog]} />
    </section>
  </main>;
}

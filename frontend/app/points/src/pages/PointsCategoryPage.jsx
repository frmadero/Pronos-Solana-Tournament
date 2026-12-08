import React, { useEffect, useMemo, useState } from 'react';
import { matchesMarketSearch, normalizeSearchText } from '../lib/marketSearch.js';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLang, useT } from '@app/lib/i18n.js';
import { useIsMobile } from '@app/lib/useIsMobile.js';
import {
  PUBLIC_GEO_FILTERS,
  marketInCategory,
  marketInGeo,
  marketInTopic,
  marketInWormTopic,
} from '../lib/pointsCategoryFilters.js';
import PointsMarketCard from '../components/PointsMarketCard.jsx';
import WormCatalogPager from '../components/WormCatalogPager.jsx';
import WormEventCard from '../components/WormEventCard.jsx';
import WormResolvedEventCard from '../components/WormResolvedEventCard.jsx';
import WormWeatherCityCard from '../components/WormWeatherCityCard.jsx';
import { groupResolvedWormEventCards, groupWormEventCards } from '../lib/wormEvents.js';
import { groupWormWeatherCards } from '../lib/wormWeatherCities.js';
import { useWormCatalog, wormClient } from '../lib/useWormCatalog.js';
import { toWormPronosCard, WORM_CATEGORIES } from '../lib/wormDiscovery.js';
import { groupSoccerLeagues, mergeWormSoccerLeagues } from '../lib/wormSoccerLeagues.js';
import PointsLeaguePicker from '../components/PointsLeaguePicker.jsx';
import PointsMarketSort from '../components/PointsMarketSort.jsx';
import { orderPointsMarkets, resolvePointsMarketSort } from '@app/lib/pointsMarketOrdering.js';
import { MarketGridSkeleton } from '../components/PointsSkeleton.jsx';
import { WORM_TOPIC_FILTERS, wormTopicFilter } from '../../../../shared/worm-topic-filters.js';

// Slug → i18n key for the page header. Falls back to the category
// itself when missing (so adding a new /c/foo route "just works").
const SLUG_TO_TITLE_KEY = {
  deportes:    'points.cat.deportes',
  esports:     'points.cat.esports',
  neta:        'points.cat.neta',
  musica:      'points.cat.musica',
  mexico:      'points.cat.mexico',
  infraestructura: 'points.cat.infraestructura',
  'nuevos-mercados': 'points.cat.worldCup',
  'world-cup':       'points.cat.worldCup',
  politica:    'points.cat.politica',
  ai:          'points.cat.ai',
  crypto:      'points.cat.crypto',
  finanzas:    'points.cat.finanzas',
  weather:     'points.topic.weather',
  porresolver: 'points.cat.porresolver',
  resueltos:   'points.cat.resueltos',
};

// Sports sub-filter tabs. `key` maps to market.sport. 'all' shows
// everything deportes-tagged. Baseball is a family — MLB + LMB share the
// 'baseball' sport and are split by league in the sidebar below.
const SPORT_TABS = [
  { key: 'all',      tKey: 'points.sport.all'      },
  { key: 'soccer',   tKey: 'points.sport.soccer'   },
  { key: 'baseball', tKey: 'points.sport.baseball' },
  { key: 'nba',      tKey: 'points.sport.nba'      },
  { key: 'nfl',      tKey: 'points.sport.nfl'      },
  { key: 'nhl',      tKey: 'points.sport.nhl', worm: true },
  { key: 'ncaaf',    tKey: 'points.sport.ncaaf',    fallback: 'NCAAF' },
  { key: 'ncaab',    tKey: 'points.sport.ncaab',    fallback: 'NCAAB' },
  { key: 'f1',       tKey: 'points.sport.f1'       },
  { key: 'tennis',   tKey: 'points.sport.tennis'   },
  { key: 'golf',     tKey: 'points.sport.golf'     },
  // Combate = fighting umbrella. Markets land here with sport='combate'
  // and league='ufc' or 'boxing'. Generator: market-gen/ufc.js; boxing
  // generator pending a data source decision.
  { key: 'combate',  tKey: 'points.sport.combate',  fallback: 'Combate' },
];

// Soccer leagues sidebar. `key` maps to market.league as set by the
// generators (see COMPETITION_TO_LEAGUE in market-gen/soccer.js and the
// espn-soccer generator).
const SOCCER_LEAGUES = [
  { key: 'all',            tKey: 'points.league.all'           },
  { key: 'uefa-cl',        tKey: 'points.league.uefaCl' },
  { key: 'uefa-nations-league', tKey: 'points.league.nationsLeague' },
  { key: 'eurocopa',       tKey: 'points.league.eurocopa' },
  { key: 'uefa-europa-league', tKey: 'points.league.europa' },
  { key: 'uefa-conference-league', tKey: 'points.league.conference' },
  { key: 'la-liga',        tKey: 'points.league.laLiga'        },
  { key: 'premier-league', tKey: 'points.league.premier'       },
  { key: 'serie-a',        tKey: 'points.league.serieA'        },
  { key: 'ligue-1', tKey: 'points.league.ligue1', fallback: 'Ligue 1' },
  { key: 'bundesliga',     tKey: 'points.league.bundesliga'    },
  { key: 'conmebol',       tKey: 'points.league.conmebol'      },
  { key: 'concacaf',       tKey: 'points.league.concacaf'      },
  { key: 'copa-libertadores', tKey: 'points.league.libertadores' },
  { key: 'leagues-cup',    tKey: 'points.league.leaguesCup'    },
  { key: 'international',  tKey: 'points.league.international' },
  { key: 'club-friendlies', tKey: 'points.league.clubFriendlies' },
  { key: 'liga-mx',        tKey: 'points.league.ligaMx'        },
  { key: 'mls',            tKey: 'points.league.mls'           },
];

// Baseball leagues sidebar — MLB, LMB, and LMP. All markets live under
// sport='baseball'; this splits them further.
const BASEBALL_LEAGUES = [
  { key: 'all', tKey: 'points.league.all' },
  { key: 'mlb', tKey: 'points.league.mlb' },
  { key: 'lmb', tKey: 'points.league.lmb' },
  { key: 'lmp', tKey: 'points.league.lmp' },
];

// Combate (fighting) leagues sidebar — UFC + Boxing today, with
// kickboxing / Bellator / PFL slots reserved for future generators.
const COMBATE_LEAGUES = [
  { key: 'all',    tKey: 'points.league.all', fallback: 'Todos' },
  { key: 'ufc',    tKey: 'points.league.ufc', fallback: 'UFC' },
  { key: 'boxing', tKey: 'points.league.boxing', fallback: 'Boxeo' },
];

// The provider keeps different slugs for some of the same sports and
// competitions. These values come from Worm's public sports catalog.
const WORM_SPORT_FILTERS = new Map([
  ['soccer', { sport: 'soccer' }],
  ['baseball', { sport: 'baseball' }],
  ['nba', { sport: 'basketball', league: 'nba' }],
  ['nfl', { sport: 'football', league: 'nfl' }],
  ['nhl', { sport: 'hockey', league: 'nhl' }],
  ['ncaaf', { sport: 'football', league: 'college-football' }],
  ['ncaab', { sport: 'basketball', league: 'mens-college-basketball' }],
  ['f1', { sport: 'racing', league: 'f1' }],
  ['tennis', { sport: 'tennis' }],
  ['combate', { sport: 'mma' }],
]);
const WORM_LEAGUE_FILTERS = new Map([
  ['soccer', new Map([
    ['uefa-cl', 'uefa.champions'], ['uefa-nations-league', 'uefa.nations'],
    ['uefa-europa-league', 'uefa.europa'], ['uefa-conference-league', 'uefa.europa.conf'],
    ['la-liga', 'esp.1'], ['premier-league', 'eng.1'], ['serie-a', 'ita.1'],
    ['ligue-1', 'fra.1'], ['bundesliga', 'ger.1'], ['leagues-cup', 'concacaf.leagues.cup'],
    ['conmebol', 'conmebol.sudamericana'], ['concacaf', 'concacaf.nations.league'],
    ['international', 'fifa.friendly'],
    ['club-friendlies', 'club.friendly'], ['liga-mx', 'mex.1'], ['mls', 'usa.1'],
  ])],
  ['baseball', new Map([['mlb', 'mlb']])],
  ['combate', new Map([['ufc', 'ufc']])],
]);

// Category tabs that want resolved markets instead of active.
const RESOLVED_SLUGS = new Set(['resueltos']);
// Category tabs that want pending markets (active + endTime in the past).

// Top-level category chips on /c/resueltos. Without these the resolved
// view dumps every settled market into one wall — and the 5-min crypto
// rollover history drowns the rest. With the chips the user can scope
// down to one category and then drill further via the existing sport /
// crypto-type filters.
const RESUELTOS_CATEGORIES = [
  { key: 'all',      tKey: 'points.cat.trending',  fallback: 'Todas' },
  { key: 'deportes', tKey: 'points.cat.deportes'   },
  { key: 'musica',   tKey: 'points.cat.musica'     },
  { key: 'mexico',   tKey: 'points.cat.mexico'     },
  { key: 'politica', tKey: 'points.cat.politica'   },
  { key: 'crypto',   tKey: 'points.cat.crypto'     },
  { key: 'finanzas', tKey: 'points.cat.finanzas'   },
];

// Crypto type sub-row — splits the BTC/ETH rapid "sube o baja" rollover
// markets out of the broader crypto bucket so users can drill into one
// or the other without the rapid stream dominating the count. The
// crypto5min flag is computed server-side from resolver_config.shape.
const CRYPTO_TYPE_TABS = [
  { key: 'all',     fallback: 'Todos'     },
  { key: 'general', fallback: 'Eventos'   },
  { key: '5min',    fallback: 'Rápidos' },
];

const MEXICO_TOPIC_TABS = [
  { key: 'all',      tKey: 'points.topic.all' },
  { key: 'general',  tKey: 'points.topic.general' },
  { key: 'politica', tKey: 'points.topic.politica' },
  { key: 'deportes', tKey: 'points.topic.deportes' },
  { key: 'finanzas', tKey: 'points.topic.finanzas' },
  { key: 'musica',   tKey: 'points.topic.musica' },
  { key: 'cine',     tKey: 'points.topic.cine' },
  { key: 'tv',       tKey: 'points.topic.tv' },
  { key: 'farandula', tKey: 'points.topic.farandula' },
  { key: 'weather',  tKey: 'points.topic.weather' },
];

const ENTERTAINMENT_TOPIC_TABS = [
  { key: 'all',      tKey: 'points.topic.all' },
  { key: 'musica',   tKey: 'points.topic.musica' },
  { key: 'cine',     tKey: 'points.topic.cine' },
  { key: 'tv',       tKey: 'points.topic.tv' },
  { key: 'farandula', tKey: 'points.topic.farandula' },
];

const CATEGORY_SLUG_ALIASES = {
  'world-cup': 'nuevos-mercados',
};

const WORM_UNFILTERED_SLUGS = new Set(['mexico', 'musica']);

function canonicalCategorySlug(value) {
  return CATEGORY_SLUG_ALIASES[value] || value;
}

const GEO_FILTER_EXCLUDED_CATEGORIES = new Set(['all', 'crypto', 'ai', 'esports', 'neta', 'world-cup', 'nuevos-mercados', 'porresolver', 'resueltos', 'noticias']);

export default function PointsCategoryPage() {
  const { slug: routeSlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const t = useT();
  const lang = useLang();
  const slug = canonicalCategorySlug(routeSlug);
  const categoryFilter = slug;
  const isResueltos = RESOLVED_SLUGS.has(slug);
  const resueltosCat = searchParams.get('cat') || 'all';
  // Drives layout collapses for the league sidebar + page padding on
  // phones. The sport sub-filter row is already overflow-scrollable
  // via existing inline styles, so it doesn't need this hook.
  const isMobile = useIsMobile();
  const [wormSports, setWormSports] = useState(null);

  const searchQuery = (searchParams.get('q') || '').trim();
  const sport = searchParams.get('sport') || 'all';
  const isEsports = slug === 'esports';
  const wormCategorySlug = isResueltos ? resueltosCat : slug;
  const showWormSoccerLeagues = wormCategorySlug === 'deportes' && sport === 'soccer';
  const needsSportsCatalog = (showWormSoccerLeagues || isEsports);
  useEffect(() => {
    if (!needsSportsCatalog) return undefined;
    const controller = new AbortController();
    wormClient.sportsCatalog({ signal: controller.signal }).then(({ sports }) => {
      if (!controller.signal.aborted) setWormSports(sports);
    }).catch(() => {
      if (!controller.signal.aborted) setWormSports(previous => previous ?? false);
    });
    return () => controller.abort();
  }, [needsSportsCatalog]);

  const soccerTabs = useMemo(() => showWormSoccerLeagues
    ? mergeWormSoccerLeagues(SOCCER_LEAGUES, WORM_LEAGUE_FILTERS.get('soccer'),
      Array.isArray(wormSports) ? wormSports.find(item => item.slug === 'soccer')?.leagues ?? [] : wormSports)
    : SOCCER_LEAGUES, [showWormSoccerLeagues, wormSports]);
  const soccerGroups = useMemo(() => groupSoccerLeagues(soccerTabs, WORM_LEAGUE_FILTERS.get('soccer')), [soccerTabs]);
  const esportsLeagues = Array.isArray(wormSports) ? wormSports.find(item => item.slug === 'esports')?.leagues ?? [] : [];
  const leagueTabs = sport === 'baseball' ? BASEBALL_LEAGUES
    : sport === 'combate' ? COMBATE_LEAGUES
      : sport === 'soccer' ? soccerTabs : [];
  const requestedLeague = searchParams.get('league');
  const leagueTab = isEsports
    ? esportsLeagues.find(tab => tab.slug === requestedLeague)
    : leagueTabs.find(tab => tab.key === requestedLeague);
  // Wait for the league index before querying a provider-only bookmark.
  const leaguePending = needsSportsCatalog && wormSports == null && Boolean(requestedLeague) && !leagueTab;
  const league = leagueTab?.key ?? leagueTab?.slug ?? (leaguePending ? requestedLeague : 'all');
  const leagueContinent = soccerGroups.find(group => group.leagues.some(tab => tab.key === league))?.key;
  const requestedContinent = searchParams.get('continent');
  const continent = leagueContinent ?? (soccerGroups.some(group => group.key === requestedContinent) ? requestedContinent : 'all');
  // Crypto-type narrower: 'all' shows everything, 'general' hides
  // 5-min rollover markets, '5min' shows only them. Applies on
  // /c/crypto and on /c/resueltos?cat=crypto.
  const cryptoType = searchParams.get('ctype') || 'all';
  const geo = searchParams.get('geo') || 'all';
  const topic = searchParams.get('topic') || 'all';
  const wormMexico = wormCategorySlug === 'mexico';
  const wormCategory = isEsports ? 'sports' : wormMexico && topic === 'weather' ? 'weather'
    : wormCategorySlug === 'musica' && isResueltos ? 'wtf'
      : WORM_CATEGORIES.find(category => category.category === wormCategorySlug)?.providerCategory;
  const scopeWormSport = wormCategory === 'sports' && (isEsports || sport !== 'all');
  const isBoxing = sport === 'combate' && league === 'boxing';
  const wormSportFilter = isEsports ? { sport: 'esports' } : isBoxing ? { sport: 'boxing' }
    : scopeWormSport ? WORM_SPORT_FILTERS.get(sport) : undefined;
  const leagueFilters = WORM_LEAGUE_FILTERS.get(sport);
  const selectedWormLeague = scopeWormSport && !isBoxing && (leagueFilters || isEsports) && league !== 'all' ? league : null;
  const wormLeague = selectedWormLeague
    ? (isEsports ? leagueTab?.slug : sport === 'soccer' ? leagueTab?.wormLeague : leagueFilters.get(selectedWormLeague))
    : wormSportFilter?.league;
  const wormSport = wormSportFilter?.sport;
  const supportedWormSport = !scopeWormSport || (wormSport && (!selectedWormLeague || wormLeague));
  const wormDiscovery = Boolean(wormCategory) || WORM_UNFILTERED_SLUGS.has(slug)
    || (isResueltos && (resueltosCat === 'all' || wormMexico));
  const wormEnabled = wormDiscovery && Boolean(supportedWormSport);
  const wormTopicTabs = wormEnabled && !isResueltos ? WORM_TOPIC_FILTERS[wormCategory] : undefined;
  const selectedWormTopic = wormTopicTabs ? wormTopicFilter(wormCategory, searchParams.get('tag')) : undefined;
  const regionalGeo = geo === 'mexico' || geo === 'latam' ? geo : undefined;
  const wormGeo = selectedWormTopic ? undefined
    : wormMexico && (isResueltos || wormCategory !== 'weather') ? (regionalGeo ?? 'mexico-latam')
      : wormCategory === 'politics' ? regionalGeo : undefined;
  const regionalCategory = wormMexico && wormGeo
    ? WORM_CATEGORIES.find(category => category.category === topic)?.providerCategory : undefined;
  const wormLeagueName = leagueTab?.name ?? (wormLeague && leagueTab ? (leagueTab.tKey ? t(leagueTab.tKey) : leagueTab.label) : null);
  const defaultSort = isResueltos ? 'new' : 'trending';
  const sort = resolvePointsMarketSort(searchParams.get('sort'), defaultSort);
  const wormSort = { trending: 'trending', closing: 'ending_soon', volume: 'total_volume', new: 'created' }[sort];
  const wormQuery = searchQuery.replace(/\s+/g, ' ');
  const wormSearch = wormQuery.length >= 2 && wormQuery.length <= 120 ? wormQuery : undefined;
  // Neta and Entertainment reuse the same event catalog and filter by topic locally.
  const wtfEventGrouping = wormSearch ? undefined : 'event';
  const wormCatalog = useWormCatalog({
    category: wormCategory ?? regionalCategory,
    sport: wormSport,
    league: wormLeague,
    tag: selectedWormTopic?.tag,
    geo: wormGeo,
    group: wormCategory === 'wtf' && !isResueltos ? wtfEventGrouping : undefined,
    q: wormSearch,
    resolved: isResueltos,
    sportsEvents: Boolean(wormSport && !wormSearch && !isResueltos),
    limit: wormSport || wormCategory === 'wtf' ? 100 : 64, sort: wormSort, lang,
    enabled: wormEnabled,
  });
  const entertainmentCatalog = useWormCatalog({
    category: 'wtf', group: wtfEventGrouping, q: wormSearch, limit: 100, sort: wormSort, lang,
    enabled: wormEnabled && slug === 'musica',
  });
  const weatherShelf = wormCategory === 'weather' && !isResueltos;
  const weatherCatalog = useWormCatalog({
    weatherEvents: true, limit: 48, lang,
    enabled: wormEnabled && !wormSearch && (weatherShelf || (slug === 'mexico' && topic === 'all')),
  });
  // Worm's country tags omit Liga MX fixtures. Use the verified league catalog.
  const regionalSoccerCatalog = useWormCatalog({
    category: 'sports', sport: 'soccer', league: 'mex.1', sportsEvents: !wormSearch,
    q: wormSearch, limit: 32, sort: wormSort, lang,
    enabled: wormEnabled && slug === 'mexico' && geo !== 'latam' && (topic === 'all' || topic === 'deportes'),
  });
  const latamSoccerCatalog = useWormCatalog({
    category: 'sports', sport: 'soccer', geo: 'latam', q: wormSearch, limit: 32, sort: wormSort, lang,
    enabled: wormEnabled && slug === 'mexico' && geo !== 'mexico' && (topic === 'all' || topic === 'deportes'),
  });
  const wormCards = useMemo(() => {
    const byId = new Map([...wormCatalog.markets, ...entertainmentCatalog.markets, ...weatherCatalog.markets,
      ...regionalSoccerCatalog.markets, ...latamSoccerCatalog.markets]
      .map(market => [market.id, market]));
    return [...byId.values()].map(market => {
      const card = toWormPronosCard(market, { lang });
      if (!card) return null;
      if (market.archiveEvent === true) card.archiveEvent = true;
      if (!wormSport) return market.crypto5min === true ? { ...card, crypto5min: true } : card;
      if (market.sport !== wormSport || (wormLeague && market.league !== wormLeague)) return null;
      return { ...card, sport: isEsports ? 'esports' : sport, league: isBoxing ? 'boxing' : selectedWormLeague ?? card.league };
    }).filter(Boolean);
  }, [wormCatalog.markets, entertainmentCatalog.markets, weatherCatalog.markets, regionalSoccerCatalog.markets,
    latamSoccerCatalog.markets, lang, sport, isEsports, isBoxing, selectedWormLeague, wormSport, wormLeague]);

  useEffect(() => {
    if (routeSlug !== slug) {
      navigate(`/c/${slug}${location.search || ''}`, { replace: true });
    }
  }, [routeSlug, slug, location.search, navigate]);

  const activeFilterCategory = isResueltos ? resueltosCat : categoryFilter;
  const supportsGeoFilters = !GEO_FILTER_EXCLUDED_CATEGORIES.has(activeFilterCategory);
  const supportsTopicFilters = activeFilterCategory === 'mexico' || activeFilterCategory === 'musica';

  const filtered = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    const now = Date.now();
    const isPending = (m) =>
      m.status === 'active'
      && m.endTime
      && new Date(m.endTime).getTime() < now;

    let out = isResueltos ? wormCards : wormCards.filter(m => !isPending(m));
    if (activeFilterCategory !== 'all') out = out.filter(m => marketInCategory(m, activeFilterCategory));

    // Sports sub-filter: only when on /c/deportes OR when scoping
    // /c/resueltos to category=deportes.
    const inDeportesContext = slug === 'deportes'
      || (RESOLVED_SLUGS.has(slug) && resueltosCat === 'deportes');
    if (inDeportesContext && sport !== 'all') {
      out = out.filter(m => (m.sport || '').toLowerCase() === sport);
      // League sidebars on soccer + baseball + combate (combat sports).
      if ((sport === 'soccer' || sport === 'baseball' || sport === 'combate') && league !== 'all') {
        out = out.filter(m => (m.league || '').toLowerCase() === league);
      }
    }

    // Crypto-type sub-filter: only when on /c/crypto OR when scoping
    // /c/resueltos to category=crypto. Server sets crypto5min=true on
    // resolver_config.shape='binary-direction' rows.
    const inCryptoContext = slug === 'crypto'
      || (RESOLVED_SLUGS.has(slug) && resueltosCat === 'crypto');
    if (inCryptoContext && cryptoType !== 'all') {
      if (cryptoType === '5min') out = out.filter(m => m.crypto5min === true);
      else if (cryptoType === 'general') out = out.filter(m => !m.crypto5min);
    }

    if (supportsGeoFilters && geo !== 'all') {
      out = out.filter(m => marketInGeo(m, geo));
    }
    if (supportsTopicFilters && topic !== 'all') {
      out = out.filter(m => marketInTopic(m, topic));
    }
    if (selectedWormTopic) {
      out = out.filter(m => marketInWormTopic(m, selectedWormTopic));
    }

    if (q) {
      out = out.filter(m => (m.source === 'worm' && selectedWormTopic && wormSearch) || matchesMarketSearch(m, q));
    }

    return orderPointsMarkets(out, sort, now);
  }, [wormCards, slug, activeFilterCategory, isResueltos, sport, league, resueltosCat, cryptoType,
    geo, topic, supportsGeoFilters, supportsTopicFilters, selectedWormTopic, searchQuery, wormSearch, sort]);

  const browseCards = useMemo(() => {
    if (isResueltos) {
      const archiveContext = (wormCatalog.archiveWinners ?? []).map(market => toWormPronosCard(market, { lang })).filter(Boolean);
      return groupResolvedWormEventCards(filtered, [...wormCards, ...archiveContext]);
    }
    const cards = groupWormEventCards(groupWormWeatherCards(filtered, lang));
    if (!weatherShelf) return cards;
    return [...cards.filter(card => card.weatherCity), ...cards.filter(card => !card.weatherCity)];
  }, [filtered, isResueltos, lang, weatherShelf, wormCards, wormCatalog.archiveWinners]);
  const resolvedWormCount = isResueltos ? filtered.filter(market => market.source === 'worm').length : 0;
  const wormCatalogs = [wormCatalog, entertainmentCatalog, weatherCatalog, regionalSoccerCatalog, latamSoccerCatalog];
  const wormPending = leaguePending || wormCatalogs.some(page => page.pending);
  const wormCanLoadMore = wormCatalogs.some(page => page.nextCursor);
  const gridLoading = !filtered.length && wormPending && !wormCanLoadMore;
  const gridError = !filtered.length && wormCatalogs.some(page => page.error);

  function setSport(next) {
    const params = new URLSearchParams(searchParams);
    if (next === 'all') params.delete('sport');
    else params.set('sport', next);
    // League selection belongs to the sport it was chosen under.
    if (next !== sport) {
      params.delete('league');
      params.delete('continent');
    }
    setSearchParams(params, { replace: true });
  }

  function setLeague(next) {
    const params = new URLSearchParams(searchParams);
    if (next === 'all') {
      params.delete('league');
    } else {
      params.set('league', next);
      const group = soccerGroups.find(region => region.leagues.some(tab => tab.key === next));
      if (sport === 'soccer' && group) params.set('continent', group.key);
    }
    setSearchParams(params, { replace: true });
  }

  function setContinent(next) {
    const params = new URLSearchParams(searchParams);
    params.delete('league');
    if (next === 'all') params.delete('continent');
    else params.set('continent', next);
    setSearchParams(params, { replace: true });
  }

  function setResueltosCat(next) {
    const params = new URLSearchParams(searchParams);
    if (next === 'all') params.delete('cat');
    else params.set('cat', next);
    // Switching the top-level category invalidates inner sub-filters
    // that don't apply outside their parent (sport only matters when
    // cat=deportes; ctype only when cat=crypto). Clear them so a
    // stale ?sport=combate doesn't filter out every musica row.
    params.delete('sport');
    params.delete('league');
    params.delete('continent');
    params.delete('ctype');
    params.delete('geo');
    params.delete('topic');
    setSearchParams(params, { replace: true });
  }

  function setCryptoType(next) {
    const params = new URLSearchParams(searchParams);
    if (next === 'all') params.delete('ctype');
    else params.set('ctype', next);
    setSearchParams(params, { replace: true });
  }

  function setGeo(next) {
    const params = new URLSearchParams(searchParams);
    if (next === 'all') params.delete('geo');
    else params.set('geo', next);
    setSearchParams(params, { replace: true });
  }

  function setTopic(next) {
    const params = new URLSearchParams(searchParams);
    if (next === 'all') params.delete('topic');
    else params.set('topic', next);
    setSearchParams(params, { replace: true });
  }

  function setWormTopic(tag) {
    const params = new URLSearchParams(searchParams);
    if (tag) params.set('tag', tag);
    else params.delete('tag');
    setSearchParams(params, { replace: true });
  }

  const titleKey = SLUG_TO_TITLE_KEY[slug] || null;
  // /c/deportes always shows the sport bar; /c/resueltos shows it only
  // when the user has scoped to category=deportes via the chip row.
  const showSportBar = slug === 'deportes'
    || (isResueltos && resueltosCat === 'deportes');
  const showLeagueSidebar = (slug === 'deportes' || (isResueltos && resueltosCat === 'deportes'))
    && (sport === 'soccer' || sport === 'baseball' || sport === 'combate');
  // Crypto-type sub-row: /c/crypto, or /c/resueltos?cat=crypto.
  const showCryptoTypeBar = slug === 'crypto'
    || (isResueltos && resueltosCat === 'crypto');
  const showGeoBar = supportsGeoFilters;
  const showTopicBar = supportsTopicFilters;
  const topicTabs = activeFilterCategory === 'musica'
    ? ENTERTAINMENT_TOPIC_TABS
    : MEXICO_TOPIC_TABS;
  return (
    <section style={{
      maxWidth: 1280,
      margin: '0 auto',
      padding: isMobile ? '16px 16px 48px' : '28px 48px 60px',
    }}>
      <h1 style={{
        fontFamily: 'var(--font-display)',
        fontSize: 28,
        letterSpacing: '0.02em',
        color: 'var(--text-primary)',
        margin: '0 0 6px',
      }}>
        {titleKey ? t(titleKey) : slug}
      </h1>
      <p style={{
        fontFamily: 'var(--font-mono)',
        fontSize: 11,
        letterSpacing: '0.1em',
        color: 'var(--text-muted)',
        textTransform: 'uppercase',
        margin: '0 0 20px',
      }}>
        {t('points.catpage.eyebrow', { n: browseCards.length })}
        {isResueltos && wormEnabled && (resolvedWormCount > 0 || (!wormCatalog.pending && !wormCatalog.error)) && (
          <span aria-live="polite">{lang === 'en'
            ? ` · ${resolvedWormCount} resolved Worm markets loaded`
            : ` · ${resolvedWormCount} mercados resueltos de Worm cargados`}</span>
        )}
      </p>

      {/* Top-level category chips — only on /c/resueltos. Lets users
          scope an otherwise-huge resolved list to one category before
          the existing sport / crypto-type sub-rows kick in. */}
      {isResueltos && (
        <div style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          overflowX: 'auto',
          marginBottom: 16,
          paddingBottom: 4,
        }}>
          {[...RESUELTOS_CATEGORIES,
            { key: 'neta', tKey: 'points.cat.neta' },
            { key: 'weather', tKey: 'points.topic.weather' }].map(c => (
            <button
              key={c.key}
              className={`filter-btn${resueltosCat === c.key ? ' active' : ''}`}
              onClick={() => setResueltosCat(c.key)}
            >
              {c.tKey ? (t(c.tKey) || c.fallback) : c.fallback}
            </button>
          ))}
        </div>
      )}

      {/* Region sub-filter — mirrors the admin taxonomy on public
          category pages without pulling crypto / World Cup into Mexico. */}
      {showGeoBar && (
        <div style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          overflowX: 'auto',
          marginBottom: 16,
          paddingBottom: 4,
        }}>
          {PUBLIC_GEO_FILTERS.map(g => (
            <button
              key={g.key}
              className={`filter-btn${geo === g.key ? ' active' : ''}`}
              onClick={() => setGeo(g.key)}
            >
              {t(g.tKey)}
            </button>
          ))}
        </div>
      )}

      {/* Topic sub-filter — Mexico & Latam uses broad subject buckets;
          Entertainment narrows to Música / Cine / TV / Farándula. */}
      {showTopicBar && (
        <div style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          overflowX: 'auto',
          marginBottom: 20,
          paddingBottom: 4,
        }}>
          {topicTabs.map(item => (
            <button
              key={item.key}
              className={`filter-btn${topic === item.key ? ' active' : ''}`}
              onClick={() => setTopic(item.key)}
            >
              {t(item.tKey)}
            </button>
          ))}
        </div>
      )}

      {/* Sports sub-filter row — /c/deportes always, /c/resueltos
          when scoped to cat=deportes. */}
      {showSportBar && (
        <div style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          overflowX: 'auto',
          marginBottom: 20,
          paddingBottom: 4,
        }}>
          {SPORT_TABS.map(s => (
            <button
              key={s.key}
              className={`filter-btn${sport === s.key ? ' active' : ''}`}
              onClick={() => setSport(s.key)}
            >
              {t(s.tKey)}
            </button>
          ))}
        </div>
      )}

      {isEsports && esportsLeagues.length > 0 && (
        <div
          role="group"
          aria-label={t('points.league.games')}
          style={{ display: 'flex', flexWrap: isMobile ? 'nowrap' : 'wrap', gap: 8, overflowX: 'auto', marginBottom: 16, paddingBottom: 4 }}
        >
          {[{ slug: 'all', name: t('points.league.allGames') }, ...esportsLeagues].map(game => (
            <button
              key={game.slug}
              type="button"
              className={`filter-btn${league === game.slug ? ' active' : ''}`}
              aria-pressed={league === game.slug}
              style={{ flexShrink: 0 }}
              onClick={() => setLeague(game.slug)}
            >
              {game.name}
            </button>
          ))}
        </div>
      )}

      {/* Crypto-type sub-filter row — /c/crypto always, /c/resueltos
          when scoped to cat=crypto. Separates the BTC/ETH 5-min
          rollover stream from the broader crypto markets. */}
      {showCryptoTypeBar && (
        <div style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          overflowX: 'auto',
          marginBottom: 20,
          paddingBottom: 4,
        }}>
          {CRYPTO_TYPE_TABS.map(c => (
            <button
              key={c.key}
              className={`filter-btn${cryptoType === c.key ? ' active' : ''}`}
              onClick={() => setCryptoType(c.key)}
            >
              {c.fallback}
            </button>
          ))}
        </div>
      )}

      {wormTopicTabs && (
        <div
          role="group"
          aria-label={lang === 'en' ? 'Market topics' : 'Temas de mercado'}
          style={{ display: 'flex', flexWrap: isMobile ? 'nowrap' : 'wrap', gap: 8, overflowX: 'auto', marginBottom: 16, paddingBottom: 4 }}
        >
          {[{ tag: '', es: 'Todos', en: 'All topics' }, ...wormTopicTabs].map(item => (
            <button
              key={item.tag}
              type="button"
              className={`filter-btn${(selectedWormTopic?.tag ?? '') === item.tag ? ' active' : ''}`}
              aria-pressed={(selectedWormTopic?.tag ?? '') === item.tag}
              style={{ flexShrink: 0 }}
              onClick={() => setWormTopic(item.tag)}
            >
              {lang === 'en' ? item.en : item.es}
            </button>
          ))}
        </div>
      )}

      {/* League controls sit above the results on mobile. */}
      {showLeagueSidebar ? (
        <div style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : '200px minmax(0, 1fr)',
          gap: isMobile ? 12 : 24,
          alignItems: 'start',
        }}>
          <aside style={{
            display: 'flex',
            flexDirection: isMobile ? 'row' : 'column',
            gap: 6,
            // Sticky only on desktop — on mobile the sidebar sits
            // inline above the grid and shouldn't follow scroll.
            position: isMobile ? 'static' : 'sticky',
            top: isMobile ? undefined : 120,
            minWidth: 0,
            overflowX: isMobile && sport !== 'soccer' ? 'auto' : undefined,
            paddingBottom: isMobile ? 4 : undefined,
          }}>
            {sport === 'soccer' ? (
              <PointsLeaguePicker
                groups={soccerGroups}
                continent={continent}
                league={league}
                quickLeague={showWormSoccerLeagues ? soccerTabs.find(tab => tab.key === 'liga-mx') : undefined}
                onContinent={setContinent}
                onLeague={setLeague}
              />
            ) : (
              <>
                <div style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 10,
                  letterSpacing: '0.1em',
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  marginBottom: 4,
                  alignSelf: isMobile ? 'center' : undefined,
                }}>
                  {t('points.catpage.leagues')}
                </div>
                {leagueTabs.map(l => (
                  <button
                    key={l.key}
                    type="button"
                    aria-pressed={league === l.key}
                    onClick={() => setLeague(l.key)}
                    style={{
                      flexShrink: 0,
                      whiteSpace: isMobile ? 'nowrap' : undefined,
                      textAlign: 'left',
                      fontFamily: 'var(--font-body)',
                      fontSize: 12,
                      padding: '8px 10px',
                      background: league === l.key ? 'var(--green-dim)' : 'transparent',
                      color: league === l.key ? 'var(--green)' : 'var(--text-secondary)',
                      border: `1px solid ${league === l.key ? 'var(--border-active)' : 'var(--border)'}`,
                      borderRadius: 8,
                      cursor: 'pointer',
                    }}
                  >
                    {l.tKey ? t(l.tKey) : l.label}
                  </button>
                ))}
              </>
            )}
          </aside>
          <MarketsGrid
            loading={gridLoading}
            error={gridError}
            defaultSort={defaultSort}
            browseCards={browseCards}
            wormLeagueName={wormLeagueName}
            searchQuery={searchQuery}
            t={t}
          />
        </div>
      ) : (
        <MarketsGrid
          loading={gridLoading}
          error={gridError}
          defaultSort={defaultSort}
          browseCards={browseCards}
          wormLeagueName={wormLeagueName}
          searchQuery={searchQuery}
          t={t}
        />
      )}
      <WormCatalogPager key={`${slug}?${searchParams.toString()}`} catalogs={wormCatalogs} pending={leaguePending} />
    </section>
  );
}

function MarketsGrid({ loading, error, browseCards, wormLeagueName, defaultSort, searchQuery, t }) {
  return (
    <div style={{ minWidth: 0 }}>
      <PointsMarketSort defaultSort={defaultSort} />
      <MarketGridResults {...{ loading, error, browseCards, wormLeagueName, searchQuery, t }} />
    </div>
  );
}

function MarketGridResults({ loading, error, browseCards, wormLeagueName, searchQuery, t }) {
  if (loading) {
    return <MarketGridSkeleton count={6} />;
  }
  if (error) {
    return (
      <>
        <div style={{
          textAlign: 'center',
          padding: 40,
          fontFamily: 'var(--font-mono)',
          fontSize: 13,
          color: 'var(--danger)',
        }}>
          {t('points.home.loadError')}
        </div>
      </>
    );
  }
  if (browseCards.length === 0) {
    return (
      <div style={{
        textAlign: 'center',
        padding: 60,
        fontFamily: 'var(--font-mono)',
        fontSize: 13,
        color: 'var(--text-muted)',
      }}>
        {searchQuery
          ? t('points.home.emptySearch', { q: searchQuery })
          : t('points.home.empty')}
      </div>
    );
  }
  return (
    <div className="markets-grid">
      {browseCards.map(m => m.weatherCity
        ? <WormWeatherCityCard key={m.id} market={m} />
        : m.wormEventId && m.archiveEvent
          ? <WormResolvedEventCard key={m.id} market={m} leagueName={wormLeagueName} />
          : m.wormEventId
            ? <WormEventCard key={m.id} market={m} leagueName={wormLeagueName} />
            : <PointsMarketCard key={m.id} market={m} />
      )}
    </div>
  );
}

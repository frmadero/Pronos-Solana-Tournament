// ─── I18N ────────────────────────────────────────────────────────────────────
// Tiny dictionary-based translation layer for the Pronos UI chrome and the
// language-aware market text fields emitted by our APIs.
//
// Usage:
//   import { useT, setLang } from '../lib/i18n.js';
//   function MyButton() {
//     const t = useT();
//     return <button>{t('nav.predict')}</button>;
//   }
//
// To add a string: add a key under STRINGS with both `es` and `en`. Missing
// keys fall back to Spanish, then to the raw key, so it's safe to ship a
// partial translation.

import { useEffect, useState } from 'react';

const STORAGE_KEY = 'pronos-lang';
const CHANGE_EVENT = 'pronos-lang-change';

export const LANGS = ['es', 'en'];
export const DEFAULT_LANG = 'es';

// Read saved language. Defaults to Spanish — switching is opt-in via the toggle
// so existing users see no change unless they explicitly choose English.
export function getLang() {
  if (typeof window === 'undefined') return DEFAULT_LANG;
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return LANGS.includes(v) ? v : DEFAULT_LANG;
  } catch (_) {
    return DEFAULT_LANG;
  }
}

export function setLang(lang) {
  if (!LANGS.includes(lang)) return;
  try { window.localStorage.setItem(STORAGE_KEY, lang); } catch (_) {}
  // Broadcast so every useT() subscriber re-renders without prop-drilling
  // through React Router.
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: lang }));
}

// React hook: returns a `t(key, vars)` function and re-renders the calling
// component whenever the language changes.
export function useT() {
  const [lang, setLocalLang] = useState(getLang);
  useEffect(() => {
    const handler = (e) => setLocalLang(e.detail || getLang());
    window.addEventListener(CHANGE_EVENT, handler);
    return () => window.removeEventListener(CHANGE_EVENT, handler);
  }, []);
  return (key, vars) => translate(key, lang, vars);
}

// Same as useT but exposes the language string itself (for conditional copy
// or formatting that doesn't fit a single key).
export function useLang() {
  const [lang, setLocalLang] = useState(getLang);
  useEffect(() => {
    const handler = (e) => setLocalLang(e.detail || getLang());
    window.addEventListener(CHANGE_EVENT, handler);
    return () => window.removeEventListener(CHANGE_EVENT, handler);
  }, []);
  return lang;
}

// Pure translator — usable outside React components if needed.
export function translate(key, lang, vars) {
  const entry = STRINGS[key];
  if (!entry) return key;
  let str = entry[lang] || entry[DEFAULT_LANG] || key;
  if (vars && typeof str === 'string') {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return str;
}

const STRINGS = {
  'footer.copyright':         { es: '© 2026 Pronos · El primer mercado de predicciones on-chain para LATAM',
                                en: '© 2026 Pronos · The first on-chain prediction market for LATAM' },
  'footer.home':              { es: 'Inicio',               en: 'Home' },
  'footer.contact':           { es: 'Contacto',             en: 'Contact' },
  'points.nav.mobileNavigation': { es: 'Navegación principal', en: 'Primary navigation' },
  'points.nav.mobileMarkets': { es: 'Mercados', en: 'Markets' },
  'points.nav.markets':       { es: 'El mercado',            en: 'Markets' },
  'points.nav.portfolio':     { es: 'Portafolio',            en: 'Portfolio' },
  'points.nav.admin':         { es: 'Admin',                 en: 'Admin' },
  'points.nav.signOut':       { es: 'Cerrar sesión',         en: 'Sign out' },
  'points.nav.balance':       { es: 'Balance',               en: 'Balance' },
  'points.nav.search':        { es: 'Buscar mercado…',       en: 'Search market…' },
  'points.nav.account':       { es: 'Cuenta',               en: 'Account' },
  'points.nav.menu':          { es: 'Menú',                 en: 'Menu' },
  'points.nav.appearance':    { es: 'Apariencia',           en: 'Appearance' },
  'points.nav.light':         { es: 'Claro',                en: 'Light' },
  'points.nav.dark':          { es: 'Oscuro',               en: 'Dark' },
  'points.nav.lang':          { es: 'Idioma',                en: 'Language' },
  'points.nav.signUp':        { es: 'Únete',                 en: 'Log In' },
  'points.home.loadError':    { es: 'No pudimos cargar los mercados. Intenta otra vez.', en: 'Could not load markets. Try again.' },
  'points.cat.trending':      { es: 'Trending',               en: 'Trending' },
  'points.cat.worldCup':      { es: 'Nuevos mercados',        en: 'New markets' },
  'points.cat.esports':       { es: 'Esports',                en: 'Esports' },
  'points.cat.neta':          { es: 'Neta?',                  en: 'Neta?' },
  'points.cat.deportes':      { es: 'Deportes',               en: 'Sports' },
  'points.cat.musica':        { es: 'Entretenimiento',        en: 'Entertainment' },
  'points.cat.navigation': { es: 'Categorías de mercado', en: 'Market categories' },
  'points.cat.mexico':        { es: 'México y Latam',         en: 'Mexico & Latam' },
  'points.cat.infraestructura': { es: 'Infraestructura',       en: 'Infrastructure' },
  'points.cat.politica':      { es: 'Política Intl.',         en: 'World Politics' },
  'points.cat.ai':            { es: 'IA',                     en: 'AI' },
  'points.cat.crypto':        { es: 'Crypto',                 en: 'Crypto' },
  'points.cat.finanzas':      { es: 'Finanzas',               en: 'Finance' },
  'points.cat.porresolver':   { es: 'Por resolver',           en: 'To resolve' },
  'points.cat.resueltos':     { es: 'Resueltos',              en: 'Resolved' },
  'points.catpage.eyebrow':   { es: '{n} mercados',           en: '{n} markets' },
  'points.league.region.northCentralAmerica': { es: 'Norteamérica y Centroamérica', en: 'North and Central America' },
  'points.league.region.europe':        { es: 'Europa',               en: 'Europe' },
  'points.league.region.southAmerica':  { es: 'Sudamérica',           en: 'South America' },
  'points.league.region.asia':          { es: 'Asia',                 en: 'Asia' },
  'points.league.region.africa':        { es: 'África',               en: 'Africa' },
  'points.league.region.oceania':       { es: 'Oceanía',              en: 'Oceania' },
  'points.league.region.international': { es: 'Internacional',       en: 'International' },
  'points.league.region.other':         { es: 'Otras regiones',      en: 'Other regions' },
  'points.league.games':      { es: 'Juegos',                 en: 'Games' },
  'points.league.allGames':   { es: 'Todos',                  en: 'All games' },
  'points.catpage.leagues':   { es: 'Ligas',                  en: 'Leagues' },
  'points.geo.all':           { es: 'Todos',                  en: 'All' },
  'points.geo.mexico':        { es: 'México',                 en: 'Mexico' },
  'points.geo.latam':         { es: 'Latam',                  en: 'Latam' },
  'points.topic.all':         { es: 'Todas',                  en: 'All' },
  'points.topic.general':     { es: 'General',                en: 'General' },
  'points.topic.politica':    { es: 'Política',               en: 'Politics' },
  'points.topic.deportes':    { es: 'Deportes',               en: 'Sports' },
  'points.topic.finanzas':    { es: 'Finanzas',               en: 'Finance' },
  'points.topic.musica':      { es: 'Música',                 en: 'Music' },
  'points.topic.cine':        { es: 'Cine',                   en: 'Film' },
  'points.topic.tv':          { es: 'TV',                     en: 'TV' },
  'points.topic.farandula':   { es: 'Farándula',              en: 'Pop Culture' },
  'points.topic.weather':     { es: 'Clima',                  en: 'Weather' },
  'points.sport.all':         { es: 'Todos',                  en: 'All' },
  'points.sport.soccer':      { es: 'Fútbol',                en: 'Soccer' },
  'points.sport.baseball':    { es: 'Béisbol',               en: 'Baseball' },
  'points.sport.nba':         { es: 'NBA',                    en: 'NBA' },
  'points.sport.nhl':         { es: 'NHL',                    en: 'NHL' },
  'points.sport.nfl':         { es: 'NFL',                    en: 'NFL' },
  'points.sport.ncaaf':       { es: 'NCAAF',                  en: 'NCAAF' },
  'points.sport.ncaab':       { es: 'NCAAB',                  en: 'NCAAB' },
  'points.sport.f1':          { es: 'F1',                     en: 'F1' },
  'points.sport.tennis':      { es: 'Tenis',                 en: 'Tennis' },
  'points.sport.golf':        { es: 'Golf',                  en: 'Golf' },
  'points.sport.combate':     { es: 'Combate',               en: 'Fighting' },
  'points.league.all':        { es: 'Todas',                  en: 'All' },
  'points.league.ufc':        { es: 'UFC',                    en: 'UFC' },
  'points.league.boxing':     { es: 'Boxeo',                  en: 'Boxing' },
  'points.league.uefaCl':     { es: 'UEFA Champions League',  en: 'UEFA Champions League' },
  'points.league.nationsLeague': { es: 'UEFA Nations League', en: 'UEFA Nations League' },
  'points.league.eurocopa':   { es: 'Eurocopa',               en: 'UEFA Euro' },
  'points.league.conmebol':   { es: 'CONMEBOL',               en: 'CONMEBOL' },
  'points.league.concacaf':   { es: 'CONCACAF',               en: 'CONCACAF' },
  'points.league.libertadores': { es: 'Copa Libertadores',     en: 'Copa Libertadores' },
  'points.league.europa':     { es: 'UEFA Europa League',     en: 'UEFA Europa League' },
  'points.league.conference': { es: 'UEFA Conference League', en: 'UEFA Conference League' },
  'points.league.laLiga':     { es: 'La Liga',                en: 'La Liga' },
  'points.league.premier':    { es: 'Premier League',         en: 'Premier League' },
  'points.league.serieA':     { es: 'Serie A',                en: 'Serie A' },
  'points.league.ligue1': { es: 'Ligue 1', en: 'Ligue 1' },
  'points.league.bundesliga': { es: 'Bundesliga',             en: 'Bundesliga' },
  'points.league.ligaMx':     { es: 'Liga MX',                en: 'Liga MX' },
  'points.league.mls':        { es: 'MLS',                    en: 'MLS' },
  'points.league.leaguesCup': { es: 'Leagues Cup',            en: 'Leagues Cup' },
  'points.league.international': { es: 'Internacional',        en: 'International' },
  'points.league.clubFriendlies': { es: 'Amistosos de clubes', en: 'Club Friendlies' },
  'points.league.mlb':        { es: 'MLB',                    en: 'MLB' },
  'points.league.lmb':        { es: 'LMB',                    en: 'LMB' },
  'points.league.lmp':        { es: 'LMP',                    en: 'LMP' },
  'points.card.resolved':     { es: 'Resuelto',              en: 'Resolved' },
  'points.sort.label':    { es: 'Ordenar mercados', en: 'Sort markets' },
  'points.sort.trending': { es: 'Tendencia', en: 'Trending' },
  'points.sort.volume':   { es: 'Más volumen', en: 'Highest volume' },
  'points.sort.new':      { es: 'Nuevos', en: 'Newest' },
  'points.sort.closing':  { es: 'Cierran pronto', en: 'Closing soon' },
  'points.home.empty':        { es: 'No hay mercados en esta categoría.', en: 'No markets in this category.' },
  'points.home.emptySearch':  { es: 'No hay resultados para "{q}".', en: 'No results for "{q}".' },
  'points.home.loading':      { es: 'Cargando mercados…',    en: 'Loading markets…' },
  'points.detail.chooseOutcomeCta': { es: 'Elegir resultado', en: 'Choose outcome' },
  'points.buy.title':         { es: 'Comprar',                en: 'Buy' },
  'points.portfolio.title':   { es: 'Portafolio',            en: 'Portfolio' },
};

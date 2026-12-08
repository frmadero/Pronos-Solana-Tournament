import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Menu, Search, Settings2 } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { usePointsAuth } from '@app/lib/pointsAuth.js';
import { setLang, useLang, useT } from '@app/lib/i18n.js';
import { Input } from '../ui/index.jsx';
import { useSolanaRecordingSession } from '../lib/solanaRecordingSession.jsx';
import PointsBottomNav from './PointsBottomNav.jsx';
import './PointsNav.css';
import './points-browse.css';

const navLinkStyle = {
  fontFamily: 'var(--font-body)',
  fontSize: 'var(--text-sm)',
  color: 'var(--points-caption)',
  textDecoration: 'none',
};

export default function PointsNav({ onOpenLogin, onOpenWallet, isAdmin, isAdminWorkspace, showBottomNav }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [search, setSearch] = useSearchParams();
  const { authenticated, user, logout } = usePointsAuth();
  const recording = useSolanaRecordingSession();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const menu = useRef(null);
  const menuButton = useRef(null);
  const searchField = useRef(null);
  const menuId = useId();
  const lang = useLang();
  const t = useT();
  const signedIn = Boolean(recording.session || authenticated);
  const email = recording.session?.email || user?.email;
  const name = user?.username || email?.split('@', 1)[0];
  const wallet = lang === 'en' ? 'Demo wallet' : 'Cartera de demo';
  const balance = recording.session && new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'es-MX', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(recording.session.balanceMinor / 100);

  useEffect(() => {
    function update() { setScrolled(window.scrollY > 8); }
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('pronos-theme', theme); } catch { /* storage may be blocked */ }
  }, [theme]);

  useEffect(() => {
    function keydown(event) {
      if (event.key === 'Escape' && open) {
        setOpen(false);
        menuButton.current?.focus();
      }
      if (event.key === '/' && !event.target.matches?.('input, textarea, select, [contenteditable]') && searchField.current) {
        event.preventDefault();
        searchField.current.focus();
      }
    }
    function dismiss(event) {
      if (!menu.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('keydown', keydown);
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('keydown', keydown);
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  function updateSearch(event) {
    const value = event.target.value;
    if (pathname !== '/' && !pathname.startsWith('/c/')) {
      navigate(value ? `/?q=${encodeURIComponent(value)}` : '/', { replace: true });
      return;
    }
    const next = new URLSearchParams(search);
    next.delete('cursor');
    if (value) next.set('q', value);
    else next.delete('q');
    setSearch(next, { replace: true });
  }

  async function signOut() {
    try {
      if (recording.session) await recording.act('logout');
      else await logout();
      setOpen(false);
      navigate('/');
    } catch { /* keep the account menu available to retry */ }
  }

  function openPanel(action) {
    setOpen(false);
    action();
  }

  const query = search.get('q') || '';
  return <>
    <nav id="nav" className={`points-nav${scrolled ? ' scrolled' : ''}`}>
      <Link to="/" className="nav-logo" style={{ textDecoration: 'none' }}>PRONOS<span className="green-dot" /></Link>
      {!isAdminWorkspace && <div className="points-nav-search" style={{ position: 'relative', flex: '1 1 auto', maxWidth: 420, margin: '0 16px', minWidth: 0 }}>
        <Search aria-hidden="true" className="points-nav-search-icon" size={16} />
        <Input ref={searchField} className="points-nav-search-field" type="search"
          aria-keyshortcuts="/" value={query} onChange={updateSearch}
          placeholder={t('points.nav.search')} aria-label={t('points.nav.search')} />
        {!query && <kbd className="points-search-shortcut" aria-hidden="true">/</kbd>}
      </div>}
      <div className="nav-links">
        <Link to="/" style={navLinkStyle}>{t('points.nav.markets')}</Link>
        {recording.session && <Link to="/portfolio" style={navLinkStyle}>{t('points.nav.portfolio')}</Link>}
        {isAdmin && <Link to="/admin" style={navLinkStyle}>{t('points.nav.admin')}</Link>}
      </div>
      <div className="points-nav-actions">
        {recording.session && <button type="button" className="points-account-trigger solana-recording-wallet-trigger"
          onClick={() => openPanel(onOpenWallet)} aria-label={`${wallet} · ${balance} MXN`}>{balance} MXN</button>}
        {!signedIn && onOpenLogin && <button type="button" className="nav-signup-cta" onClick={() => openPanel(onOpenLogin)}>{t('points.nav.signUp')}</button>}
        <div className="points-account" ref={menu}>
          <button ref={menuButton} type="button" className={`points-account-trigger${signedIn ? '' : ' points-account-trigger-guest'}`}
            aria-label={signedIn ? undefined : t('points.nav.menu')} aria-expanded={open} aria-controls={menuId} onClick={() => setOpen(value => !value)}>
            {signedIn ? <><span className="points-account-trigger-name">{name ? `@${name}` : t('points.nav.account')}</span><ChevronDown aria-hidden="true" size={14} /></>
              : <><Settings2 aria-hidden="true" className="points-account-settings-icon" size={18} /><Menu aria-hidden="true" className="points-account-menu-icon" size={18} /></>}
          </button>
          <div className={`points-account-panel${showBottomNav ? ' points-menu-with-bottom-nav' : ''}`} id={menuId} hidden={!open}>
            {signedIn && <div className="points-account-summary">
              <div className="points-account-name">{email || name}</div>
              {recording.session && <div className="points-account-balance"><span>{t('points.nav.balance')}</span><strong>{balance} <span>MXN</span></strong></div>}
            </div>}
            <Link to="/" onClick={() => setOpen(false)} className="points-account-compact-link points-menu-primary">{t('points.nav.markets')}</Link>
            {recording.session && <>
              <Link to="/portfolio" onClick={() => setOpen(false)} className="points-menu-primary">{t('points.nav.portfolio')}</Link>
              <button type="button" onClick={() => openPanel(onOpenWallet)}>{wallet}</button>
            </>}
            {isAdmin && <Link to="/admin" onClick={() => setOpen(false)}>{t('points.nav.admin')}</Link>}
            <div className="points-account-preferences">
              <div className="points-account-preference" role="group" aria-label={t('points.nav.lang')}>
                <span>{t('points.nav.lang')}</span><div className="points-account-options">
                  <button type="button" aria-label="Español" lang="es" aria-pressed={lang === 'es'} onClick={() => setLang('es')}>ES</button>
                  <button type="button" aria-label="English" lang="en" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
                </div>
              </div>
              <div className="points-account-preference" role="group" aria-label={t('points.nav.appearance')}>
                <span>{t('points.nav.appearance')}</span><div className="points-account-options">
                  <button type="button" aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>{t('points.nav.light')}</button>
                  <button type="button" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>{t('points.nav.dark')}</button>
                </div>
              </div>
            </div>
            {signedIn ? <button type="button" onClick={signOut} disabled={recording.pending}>{t('points.nav.signOut')}</button>
              : onOpenLogin && <button type="button" className="points-account-mobile-signup" onClick={() => openPanel(onOpenLogin)}>{t('points.nav.signUp')}</button>}
          </div>
        </div>
      </div>
    </nav>
    {showBottomNav && <PointsBottomNav authenticated={signedIn} onOpenLogin={onOpenLogin} showPortfolio={Boolean(onOpenWallet)} />}
  </>;
}

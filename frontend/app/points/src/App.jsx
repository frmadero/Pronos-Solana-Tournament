import React, { Suspense, lazy, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useLang } from '@app/lib/i18n.js';
import { usePointsAuth } from '@app/lib/pointsAuth.js';
import Footer from '@app/components/Footer.jsx';
import {
  WORM_CATALOG_PATH, WORM_EVENT_PATH, WORM_OSCARS_PATH,
  WORM_SPORTS_EVENT_PATH, WORM_WEATHER_CITY_PATH,
} from '@app/lib/wormRoutes.js';
import PointsCategoryBar from './components/PointsCategoryBar.jsx';
import PointsNav from './components/PointsNav.jsx';
import { solanaRecordingDemoEnabled } from './lib/solanaRecordingDemo.js';
import { SolanaRecordingSessionProvider } from './lib/solanaRecordingSession.jsx';

const Home = lazy(() => import('./pages/PointsHome.jsx'));
const Category = lazy(() => import('./pages/PointsCategoryPage.jsx'));
const WormMarket = lazy(() => import('./pages/PointsWormMarket.jsx'));
const WormEvent = lazy(() => import('./pages/PointsWormEvent.jsx'));
const WormWeatherCity = lazy(() => import('./pages/PointsWormWeatherCity.jsx'));
const WormSportsEvent = lazy(() => import('./pages/PointsWormSportsEvent.jsx'));
const WormOscars = lazy(() => import('./pages/PointsWormOscars.jsx'));
const WormStream = lazy(() => import('./pages/PointsWormStream.jsx'));
const RecordingPortfolio = solanaRecordingDemoEnabled
  ? lazy(() => import('./pages/SolanaRecordingPortfolio.jsx')) : null;
const RecordingDemo = solanaRecordingDemoEnabled
  ? lazy(() => import('./components/SolanaRecordingDemo.jsx')) : null;
const OperatorAdmin = import.meta.env.VITE_SOLANA_OPERATOR_ENABLED === 'true'
  ? lazy(() => import('./pages/SolanaOperatorAdmin.jsx')) : null;
const OperatorLogin = import.meta.env.VITE_SOLANA_OPERATOR_ENABLED === 'true'
  ? lazy(() => import('@app/components/PointsLoginModal.jsx')) : null;

export function isWormStreamPath(pathname) {
  return /^\/solana\/stream\/?$/.test(pathname);
}

function Loading() {
  const english = useLang() === 'en';
  return <main className="points-loading" role="status">{english ? 'Loading…' : 'Cargando…'}</main>;
}

function MissingPage() {
  const english = useLang() === 'en';
  return <main className="points-loading">
    <p>{english ? 'This page is unavailable.' : 'Esta página no está disponible.'}</p>
    <Link to="/">{english ? 'Browse markets' : 'Ver mercados'}</Link>
  </main>;
}

function AdminRoute({ onOpenLogin }) {
  const { authenticated, loading, user } = usePointsAuth();
  const english = useLang() === 'en';
  if (loading) return <Loading />;
  if (authenticated && user?.isAdmin === true) return <OperatorAdmin />;
  return <main className="points-loading">
    <p>{english ? 'You do not have admin access.' : 'No tienes acceso de admin.'}</p>
    {!authenticated && <button className="btn-primary" onClick={onOpenLogin} type="button">
      {english ? 'Sign in' : 'Iniciar sesión'}
    </button>}
  </main>;
}

function Shell() {
  const { pathname } = useLocation();
  const { user } = usePointsAuth();
  const [panel, setPanel] = useState(null);
  const openLogin = RecordingDemo || OperatorLogin ? () => setPanel('login') : undefined;
  const openWallet = RecordingDemo ? () => setPanel('wallet') : undefined;
  const closePanel = () => setPanel(null);
  const adminPath = Boolean(OperatorAdmin && pathname.replace(/\/+$/, '') === '/admin');
  const showCategoryBar = pathname === '/' || pathname.startsWith('/c/') || pathname.startsWith(WORM_CATALOG_PATH);

  return (
    <div className={adminPath ? undefined : 'points-app-with-bottom-nav'}>
      <PointsNav onOpenLogin={openLogin} onOpenWallet={openWallet}
        isAdmin={Boolean(OperatorAdmin && user?.isAdmin === true)}
        isAdminWorkspace={adminPath} showBottomNav={!adminPath} />
      {RecordingDemo && <Suspense fallback={null}><RecordingDemo panel={panel} onClose={closePanel} /></Suspense>}
      {showCategoryBar && <PointsCategoryBar />}
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/c/deportes/uefa-champions-league" element={<Navigate to="/c/deportes?sport=soccer&amp;league=uefa-cl" replace />} />
          <Route path="/c/:slug" element={<Category />} />
          <Route path={`${WORM_WEATHER_CITY_PATH}/:city`} element={<WormWeatherCity />} />
          <Route path={`${WORM_SPORTS_EVENT_PATH}/:eventId`} element={<WormSportsEvent />} />
          <Route path={`${WORM_EVENT_PATH}/:eventId`} element={<WormEvent onOpenLogin={openLogin} />} />
          <Route path={`${WORM_OSCARS_PATH}/:year`} element={<WormOscars />} />
          <Route path={`${WORM_CATALOG_PATH}/:id?`} element={<WormMarket onOpenLogin={openLogin} />} />
          {RecordingPortfolio && <Route path="/portfolio" element={<RecordingPortfolio onOpenLogin={openLogin} onOpenWallet={openWallet} />} />}
          {OperatorAdmin && <Route path="/admin" element={<AdminRoute onOpenLogin={openLogin} />} />}
          <Route path="*" element={<MissingPage />} />
        </Routes>
      </Suspense>
      {!RecordingDemo && OperatorLogin && panel === 'login' && <Suspense fallback={null}><OperatorLogin onClose={closePanel} /></Suspense>}
      {!adminPath && <Footer basePath="/solana" />}
    </div>
  );
}

export default function App() {
  if (isWormStreamPath(window.location.pathname)) {
    return <Suspense fallback={<Loading />}><WormStream /></Suspense>;
  }
  return (
    <BrowserRouter basename="/solana">
      {RecordingDemo ? <SolanaRecordingSessionProvider><Shell /></SolanaRecordingSessionProvider> : <Shell />}
    </BrowserRouter>
  );
}

import React, { useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useLang, useT } from '@app/lib/i18n.js';
import { wormMarketPath } from '@app/lib/wormRoutes.js';
import { wormCardDateLabel } from '../lib/wormCardDate.js';
import WormCardBook from './WormCardBook.jsx';
import WormMarketArtwork from './WormMarketArtwork.jsx';
import WormResolvedResult from './WormResolvedResult.jsx';

export default function WormMarketCard({ market, returnState, wormVolume }) {
  const lang = useLang();
  const t = useT();
  const cardRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const title = market.displayTitle || market.question || '';
  const to = wormMarketPath(market.id);
  const state = { from: location.pathname + location.search, returnState };
  const date = wormCardDateLabel(market, lang);
  const resolved = market.status === 'resolved';
  const viewMarket = lang === 'en' ? 'View market' : 'Ver mercado';

  function openCard(event) {
    if (!event.target.closest('a, button')) navigate(to, { state });
  }

  return <article className="mock-card points-market-card points-ui-card" data-market-source="worm" ref={cardRef} onClick={openCard}>
    <div className="mock-card-header"><div className="points-card-badges">
      <span className="points-card-category">{market.categoryLabel}</span>
      {resolved && <span className="mock-card-badge points-card-status is-accent">{t('points.card.resolved')}</span>}
    </div></div>
    <div className="mock-card-body">
      <div className="points-card-title-row" style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 8 }}>
        <WormMarketArtwork market={market} lang={lang} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <Link className="worm-event-card-link" to={to} state={state}><p className="mock-card-title" style={{ margin: 0 }}>{title}</p></Link>
        </div>
      </div>
    </div>
    {resolved ? <WormResolvedResult market={market} lang={lang} className="points-card-subtitle" />
      : <WormCardBook marketId={market.id} cardRef={cardRef} lang={lang} market={market} live={market.status === 'active'}
          returnState={state} volume={wormVolume} linkOutcomes />}
    <div className="mock-card-footer">
      <Link className="worm-event-card-link" to={to} state={state} aria-label={`${viewMarket} · ${title}`}>
        <span className="mock-card-deadline">{date ?? viewMarket} →</span>
      </Link>
    </div>
  </article>;
}

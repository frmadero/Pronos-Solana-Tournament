import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { pointsPublicAssetSrc } from '@app/lib/publicAssets.js';
import { wormMarketPath } from '@app/lib/wormRoutes.js';
import { useWormCardBook } from '../lib/useWormCardBook.js';
import { wormClient } from '../lib/useWormCatalog.js';
import { wormSoccerCrest, wormSoccerMatchRows, wormSoccerTeamProfile } from '../lib/wormSoccerMatch.js';
import { wormOutcomePath, wormTeamMatch, wormTeamScope } from '../lib/wormOutcomePreview.js';
import WormCardQuote from './WormCardQuote.jsx';
import WormMarketVolume from './WormMarketVolume.jsx';
import './WormSoccerRows.css';

function SoccerCrest({ logo, label }) {
  const [failed, setFailed] = useState(false);
  const initials = label?.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  return (
    <span className="worm-soccer-row-crest" aria-hidden="true">
      {logo && !failed ? <img src={pointsPublicAssetSrc(logo)} alt="" width="26" height="26" loading="lazy" onError={() => setFailed(true)} />
        : initials && <span className="worm-soccer-crest-initials">{initials}</span>}
    </span>
  );
}

function useSoccerTeamCrests(rows, league, eventLogo) {
  const scope = wormTeamScope({ sport: 'soccer', league, eventLogo });
  const teams = rows.map(row => wormSoccerTeamProfile(row, scope.league));
  return rows.map((row, index) => {
    const team = teams[index];
    return { row, team, logo: wormSoccerCrest(row, team, {}, eventLogo) };
  });
}

export function WormTeamCrest({ team, logo, withName = false }) {
  return (
    <span className={`worm-soccer-team-link${withName ? ' worm-soccer-team-link-named' : ''}`}>
      <SoccerCrest key={logo} logo={logo} label={team.name} />
      {withName && <span>{team.name}</span>}
    </span>
  );
}

export function WormMarketTeams({ market, eventId, lang }) {
  const direct = wormTeamMatch(market);
  const { sport } = wormTeamScope(market);
  const needsSoccerFallback = direct.length === 0 && (!sport || sport === 'soccer');
  const [detail, setDetail] = useState(null);
  useEffect(() => {
    if (!eventId || !needsSoccerFallback) return undefined;
    const controller = new AbortController();
    wormClient.soccerCard(eventId, { signal: controller.signal }).then(card => {
      if (!controller.signal.aborted) setDetail(card);
    }).catch(() => {
      // The child market's book, chart, and rules load independently.
    });
    return () => controller.abort();
  }, [eventId, needsSoccerFallback]);
  const fixture = detail?.eventId === eventId ? detail : null;
  const rows = wormSoccerMatchRows(fixture?.outcomes).filter(row => row.role !== 'draw');
  const backup = useSoccerTeamCrests(rows, fixture?.league || market?.league, fixture?.logo || market?.eventLogo)
    .filter(({ team, logo }) => team || logo);
  const teams = direct.length > 0 ? direct.map(team => ({ team, row: { marketId: team.slug },
    logo: team.logoUrl })) : backup;
  if (!teams.length) return null;
  return (
    <ul className="worm-soccer-market-teams" aria-label={lang === 'en' ? 'Match teams' : 'Equipos del partido'}>
      {teams.map(({ row, team, logo }) => (
        <li key={row.marketId}>
          {team ? <WormTeamCrest team={team} logo={logo} withName /> : (
            <span className="worm-soccer-team-link worm-soccer-team-link-named">
              <SoccerCrest key={logo} logo={logo} /> <span>{row.title}</span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function WormSoccerMatchRow({ row, team, logo, lang, formatPrice, returnState, cardRef, volume }) {
  const book = useWormCardBook(row.state === 'open' ? row.marketId : null, cardRef);
  const en = lang === 'en';
  const title = row.role === 'draw' ? (en ? 'Draw' : 'Empate') : team?.name || row.title;
  return (
    <li className="worm-soccer-row-layout" data-worm-event-market={row.marketId} data-match-outcome={row.role}>
      {team ? <WormTeamCrest team={team} logo={logo} /> : <SoccerCrest key={logo} logo={logo} />}
      <div className="points-card-outcome worm-soccer-match-row">
        <div className="worm-soccer-row-market">
          <Link className="points-card-outcome-label" to={wormMarketPath(row.marketId)} state={returnState}>{title}</Link>
          <WormMarketVolume marketId={row.marketId} cardRef={cardRef} row={volume} lang={lang} />
        </div>
        <Link className="points-card-odds points-ui-number is-yes" data-outcome="yes"
          to={wormOutcomePath(row.marketId, 'yes')} state={returnState}>
          <span>{en ? 'Yes' : 'Sí'}</span><WormCardQuote book={book} outcome="yes" lang={lang} format={formatPrice} />
        </Link>
        <Link className="points-card-odds points-ui-number is-no" data-outcome="no"
          to={wormOutcomePath(row.marketId, 'no')} state={returnState}>
          <span>No</span><WormCardQuote book={book} outcome="no" lang={lang} format={formatPrice} />
        </Link>
      </div>
    </li>
  );
}

export default function WormSoccerRows({ rows, lang, league, eventLogo, returnState, volumes }) {
  const cardRef = useRef(null);
  const en = lang === 'en';
  const percent = new Intl.NumberFormat(en ? 'en-US' : 'es-MX', { style: 'percent', maximumFractionDigits: 2 });
  const formatPrice = price => Number.isFinite(price) && price >= 0 && price <= 1 ? percent.format(price) : '—';
  const outcomes = useSoccerTeamCrests(rows, league, eventLogo);
  return (
    <div ref={cardRef} className="worm-soccer-match-outcomes">
      <ul className="points-card-outcomes worm-soccer-match-rows" aria-label={en ? 'Match result markets' : 'Mercados de resultado del partido'}>
        {outcomes.map(({ row, team, logo }) => (
          <WormSoccerMatchRow key={row.marketId} row={row} team={team} logo={logo} lang={lang}
            formatPrice={formatPrice} returnState={returnState} cardRef={cardRef}
            volume={volumes === undefined ? undefined : volumes?.get(row.marketId) ?? null} />
        ))}
      </ul>
    </div>
  );
}

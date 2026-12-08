import React from 'react';
import { useLang } from '@app/lib/i18n.js';
import PointsAdminWormMarkets from './PointsAdminWormMarkets.jsx';

export default function SolanaOperatorAdmin() {
  const english = useLang() === 'en';
  return <div className="pb-admin"><main className="pb-admin-main" style={{ maxWidth: 1300, margin: '0 auto' }}>
    <header className="pb-admin-heading"><h1>{english ? 'Solana tournament administration' : 'Administración del torneo Solana'}</h1></header>
    <PointsAdminWormMarkets />
  </main></div>;
}

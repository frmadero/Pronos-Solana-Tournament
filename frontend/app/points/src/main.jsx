import React from 'react';
import ReactDOM from 'react-dom/client';
import { PointsAuthProvider } from '@app/lib/pointsAuth.js';
import App, { isWormStreamPath } from './App.jsx';
import { solanaRecordingDemoEnabled } from './lib/solanaRecordingDemo.js';
import '@app/styles/base.css';
import './points.css';
import './design/tokens.css';
import './ui/primitives.css';
import './design/market.css';
import './design/profile.css';
import './design/cleanup.css';

const stream = isWormStreamPath(window.location.pathname);
if (stream) document.documentElement.dataset.wormStream = '';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <PointsAuthProvider enabled={!stream && !solanaRecordingDemoEnabled && import.meta.env.VITE_SOLANA_OPERATOR_ENABLED === 'true'}>
      <App />
    </PointsAuthProvider>
  </React.StrictMode>,
);

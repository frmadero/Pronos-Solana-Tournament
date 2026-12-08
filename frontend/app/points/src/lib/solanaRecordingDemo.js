import { setWormMxnRate } from './wormProbability.js';

const hostname = globalThis.location?.hostname ?? '';
const isProtectedPreviewHost = hostname.endsWith('.vercel.app') && !hostname.startsWith('pronos-solana-origin-');

export const solanaJudgeDemoEnabled = import.meta.env.BASE_URL === '/solana/'
  && import.meta.env.VITE_SOLANA_JUDGE_DEMO === 'true'
  && hostname === '127.0.0.1';

export const solanaRecordingDemoEnabled = solanaJudgeDemoEnabled || (
  import.meta.env.BASE_URL === '/solana/'
  && import.meta.env.VITE_WORM_SOLANA_RECORDING_DEMO === 'true'
  && isProtectedPreviewHost
);

// Reference pesos per USDC until the demo session brings a Dynerox Stage rate.
export const RECORDING_REFERENCE_MXN_PER_USDC = 19.65;

if (solanaRecordingDemoEnabled) setWormMxnRate(RECORDING_REFERENCE_MXN_PER_USDC);

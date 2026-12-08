export const WORM_SOLANA_DEMO = Object.freeze({
  eventId: '4rAsTcv3AK5iJMCkEunaCgCKFMZ8MSScLLvtpaz2xCRQ',
  marketId: 'FMNY1DZrUV96iJtGMZYp4jBGirpsab9eBU6hPVhJYnn8',
  conditionId: '0xfe1c00ef5583143875abb67bef9254a7e1a2afeb48ff83926c3c61ff947a927d',
});
export const WORM_SOLANA_PROGRAM_ID = 'FRpkfFXXLHqiqX7gXjcUqbbnLFfVYkyjkTFy8ZaGJAAJ';

export const SOLANA_RECORDING_FUNDING = Object.freeze({
  defaultMinor: 25_000,
  minMinor: 5_000,
  maxMinor: 1_000_000,
});
export const SOLANA_RECORDING_PURCHASE_MAX_MINOR = 25_000;

// Devnet market cycles the hosted demo accepts. A later cycle reuses the same
// config, mint and vault with a fresh market and trading cutoff.
export const WORM_SOLANA_DEMO_CYCLES = Object.freeze([1050, 1051, 1052]);

export function isWormSolanaDemoEnabled(env) {
  return env?.WORM_PREVIEW_ENABLED === 'true'
    && env.WORM_SOLANA_DEVNET_ENABLED === 'true';
}

export function getWormTournamentFeature(env) {
  return isWormSolanaDemoEnabled(env) ? WORM_SOLANA_DEMO : null;
}

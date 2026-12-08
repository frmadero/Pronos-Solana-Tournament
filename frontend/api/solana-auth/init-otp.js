import { clientIp, rateLimit } from '../_lib/rate-limit.js';
import {
  acceptSolanaAuthRequest,
  bindWormTournamentOtp,
  isValidSolanaEmail,
  resolveWormTournamentAccount,
  solanaAuthJsonBody,
} from '../_lib/worm-tournament-turnkey-auth.js';
import { initTournamentOtp } from '../_lib/worm-tournament-turnkey-otp.js';
import {
  beginSolanaWalletEnrollment,
  SOLANA_WALLET_ENROLLMENT_PURPOSE,
} from '../_lib/worm-tournament-wallet-enrollment.js';

export default async function handler(req, res) {
  if (!acceptSolanaAuthRequest(req, res, 'POST')) return;
  const body = solanaAuthJsonBody(req, res);
  if (!body) return;
  if (body.purpose === SOLANA_WALLET_ENROLLMENT_PURPOSE) {
    return beginSolanaWalletEnrollment(req, res, process.env, body);
  }
  if (Object.keys(body).length !== 1 || !isValidSolanaEmail(body.email)) {
    return res.status(400).json({ error: 'invalid_email' });
  }
  if (rateLimit(req, res, { key: `solana-init:ip:${clientIp(req)}`, limit: 3, windowMs: 60_000 })) return;

  const { account, status, error } = resolveWormTournamentAccount(body.email);
  if (!account) return res.status(status).json({ error });
  if (rateLimit(req, res, { key: `solana-init:account:${account.suborgId}`, limit: 8, windowMs: 900_000 })) return;

  try {
    const { otpId, otpEncryptionTargetBundle } = await initTournamentOtp(account);
    const { email, suborgId } = account;
    bindWormTournamentOtp(res, { email, suborgId, otpId });
    return res.status(200).json({ otpId, suborgId, otpEncryptionTargetBundle });
  } catch (failure) {
    console.error('[solana auth] OTP request failed', { status: failure?.status });
    return res.status(502).json({ error: 'turnkey_unavailable' });
  }
}

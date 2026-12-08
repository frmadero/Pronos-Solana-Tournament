import { clearSessionCookie } from '../_lib/session.js';
import { acceptSolanaAuthRequest, clearWormTournamentOtp } from '../_lib/worm-tournament-turnkey-auth.js';

export default function handler(req, res) {
  if (!acceptSolanaAuthRequest(req, res, 'POST')) return;
  clearSessionCookie(res);
  clearWormTournamentOtp(res);
  return res.status(200).json({ ok: true });
}

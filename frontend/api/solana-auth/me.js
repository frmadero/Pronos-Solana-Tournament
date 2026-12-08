import { isSolanaAdminEmail } from '../_lib/solana-admin.js';
import { readSession } from '../_lib/session.js';
import { resolveWormTournamentAccount } from '../_lib/worm-tournament-turnkey-auth.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'method_not_allowed' });
  }
  const session = readSession(req, res);
  if (!session) return res.status(200).json({ authenticated: false });

  const { account } = resolveWormTournamentAccount(session.email);
  return res.status(200).json({
    authenticated: true, needsUsername: false, suborgId: account.suborgId,
    email: account.email, username: account.username, solanaAddress: account.solanaAddress,
    isAdmin: isSolanaAdminEmail(account.email),
  });
}

import { readSession } from './session.js';
import { resolveWormTournamentAccount } from './worm-tournament-turnkey-auth.js';

export function isSolanaAdminEmail(email, env = process.env) {
  if (typeof email !== 'string' || typeof env.SOLANA_ADMIN_EMAILS !== 'string') return false;
  return env.SOLANA_ADMIN_EMAILS.split(',').some(entry => entry.trim().toLowerCase() === email);
}

export function requireSolanaAdmin(req, res, env = process.env) {
  const session = readSession(req, res, env);
  if (!session) {
    res.status(401).json({ error: 'not_authenticated' });
    return null;
  }
  if (!isSolanaAdminEmail(session.email, env)) {
    res.status(403).json({ error: 'forbidden' });
    return null;
  }
  const { account } = resolveWormTournamentAccount(session.email, env);
  return { ...session, username: account.username };
}

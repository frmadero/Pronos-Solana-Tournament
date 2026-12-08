import { clientIp, rateLimit } from '../_lib/rate-limit.js';
import { createSessionToken, setSessionCookie } from '../_lib/session.js';
import { isSolanaAdminEmail } from '../_lib/solana-admin.js';
import {
  acceptSolanaAuthRequest,
  bindWormTournamentOtp,
  clearWormTournamentOtp,
  isValidSolanaEmail,
  resolveWormTournamentAccount,
  solanaAuthJsonBody,
  verifyWormTournamentOtpBinding,
} from '../_lib/worm-tournament-turnkey-auth.js';
import {
  logInTournamentOtp,
  readTurnkeyJwtClaims,
  validTournamentClientSignature,
  verifyTournamentOtp,
} from '../_lib/worm-tournament-turnkey-otp.js';
import {
  finishSolanaWalletEnrollment,
  SOLANA_WALLET_ENROLLMENT_PURPOSE,
} from '../_lib/worm-tournament-wallet-enrollment.js';

const COMMON_FIELDS = ['email', 'otpId', 'suborgId', 'publicKey'];
const CODE_FIELDS = [...COMMON_FIELDS, 'encryptedOtpBundle'];
const LOGIN_FIELDS = [...COMMON_FIELDS, 'verificationToken', 'clientSignature'];

export default async function handler(req, res) {
  if (!acceptSolanaAuthRequest(req, res, 'POST')) return;
  const body = solanaAuthJsonBody(req, res);
  if (!body) return;
  if (body.purpose === SOLANA_WALLET_ENROLLMENT_PURPOSE) {
    return finishSolanaWalletEnrollment(req, res, process.env, body);
  }
  if (rateLimit(req, res, { key: `solana-verify:ip:${clientIp(req)}`, limit: 10, windowMs: 60_000 })) return;

  const { email, otpId, suborgId, publicKey, encryptedOtpBundle, verificationToken, clientSignature } = body;
  const verifyingCode = Object.hasOwn(body, 'encryptedOtpBundle');
  const fields = verifyingCode ? CODE_FIELDS : LOGIN_FIELDS;
  if (Object.keys(body).length !== fields.length || !fields.every(field => Object.hasOwn(body, field))
    || !isValidSolanaEmail(email) || typeof otpId !== 'string' || !otpId || otpId.length > 128
    || typeof suborgId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(suborgId)
    || typeof publicKey !== 'string' || !/^0[23][a-f0-9]{64}$/.test(publicKey)
    || (verifyingCode
      ? typeof encryptedOtpBundle !== 'string' || !encryptedOtpBundle || encryptedOtpBundle.length > 8192
      : !validTournamentClientSignature(body))) {
    return res.status(400).json({ error: 'invalid_input' });
  }

  const { account, status, error } = resolveWormTournamentAccount(email);
  if (!account) return res.status(status).json({ error });
  const challenge = { email: account.email, otpId, suborgId };
  const binding = verifyingCode ? challenge : { ...challenge, publicKey, verificationToken };
  if (suborgId !== account.suborgId || !verifyWormTournamentOtpBinding(req, binding)) {
    return res.status(403).json({ error: 'tournament_otp_challenge_invalid' });
  }
  if (rateLimit(req, res, { key: `solana-verify:otp:${otpId}`, limit: 8, windowMs: 600_000 })
    || rateLimit(req, res, { key: `solana-verify:account:${suborgId}`, limit: 20, windowMs: 600_000 })) return;

  try {
    if (verifyingCode) {
      const issuedToken = await verifyTournamentOtp(account, { otpId, encryptedOtpBundle, publicKey });
      bindWormTournamentOtp(res, { ...challenge, publicKey, verificationToken: issuedToken });
      return res.status(200).json({ verificationToken: issuedToken });
    }

    const session = await logInTournamentOtp(account, { verificationToken, publicKey, clientSignature });
    const expiresAt = readTurnkeyJwtClaims(session).exp;
    const token = createSessionToken({ suborgId, email: account.email, expiresAt });
    setSessionCookie(res, token, Math.min(3600, expiresAt - Math.floor(Date.now() / 1000)));
    clearWormTournamentOtp(res);
    return res.status(200).json({
      ok: true, needsUsername: false, suborgId, session,
      email: account.email, username: account.username, solanaAddress: account.solanaAddress,
      isAdmin: isSolanaAdminEmail(account.email),
    });
  } catch (failure) {
    if (verifyingCode && [400, 404].includes(failure?.status)) {
      return res.status(400).json({ error: 'invalid_code' });
    }
    console.error('[solana auth] OTP verification failed', { status: failure?.status });
    return res.status(502).json({ error: verifyingCode ? 'turnkey_unavailable' : 'session_failed' });
  }
}

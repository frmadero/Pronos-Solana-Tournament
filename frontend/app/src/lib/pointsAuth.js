import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Turnkey } from '@turnkey/sdk-browser';
import { solanaRequest } from './solanaApi.js';

let browser;
let indexedDbClient;

function turnkeyBrowser() {
  browser ??= new Turnkey({
    apiBaseUrl: import.meta.env.VITE_TURNKEY_API_BASE_URL || 'https://api.turnkey.com',
    defaultOrganizationId: import.meta.env.VITE_TURNKEY_ORGANIZATION_ID || '00000000-0000-0000-0000-000000000000',
  });
  return browser;
}

async function getIndexedDbClient() {
  if (!indexedDbClient) {
    const client = await turnkeyBrowser().indexedDbClient();
    await client.init();
    indexedDbClient = client;
  }
  return indexedDbClient;
}

const enrollmentPurpose = 'solana_wallet_enrollment';
export const solanaWalletEnrollmentEnabled = import.meta.env.VITE_WORM_SOLANA_WALLET_ENROLLMENT_ENABLED === 'true';
export const pointsSolanaExternalWalletsForTests = import.meta.env.VITE_WORM_PILOT_EXTERNAL_WALLETS === 'true';
export const pointsSolanaWalletEnabled = import.meta.env.VITE_SOLANA_OPERATOR_ENABLED === 'true' && !pointsSolanaExternalWalletsForTests;

export async function initOtp(email, enrolling = false) {
  const challenge = await solanaRequest('/solana/api/solana-auth/init-otp', {
    body: { email, ...(enrolling && { purpose: enrollmentPurpose }) },
  });
  if (!challenge.otpId || !challenge.suborgId || !challenge.otpEncryptionTargetBundle
      || (enrolling && !/^0[23][a-f0-9]{64}$/i.test(challenge.enrollmentPublicKey))) {
    throw new Error('tournament_otp_challenge_invalid');
  }
  return challenge;
}

export async function verifyOtp(input, enrolling = false) {
  const submit = body => solanaRequest('/solana/api/solana-auth/verify-otp', {
    body: enrolling ? { ...body, purpose: enrollmentPurpose } : body,
  });
  const { completeEncryptedPointsOtp, proveEncryptedPointsOtp } = await import('./pointsEncryptedOtp.js');
  if (enrolling) {
    const { data } = await proveEncryptedPointsOtp(input, { submit, sessionPublicKey: input.enrollmentPublicKey });
    if (!data.ok || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(data.solanaAddress)) throw new Error('solana_wallet_not_confirmed');
    return data;
  }
  return completeEncryptedPointsOtp(input, { submit, idb: await getIndexedDbClient() });
}

async function ownerClient(organizationId) {
  const client = await getIndexedDbClient();
  const session = await turnkeyBrowser().getSession();
  if (!session || session.organizationId !== organizationId || session.token !== await client.getPublicKey()) {
    throw Object.assign(new Error('solana_owner_login_required'), { code: 'solana_owner_login_required' });
  }
  return client;
}

export async function findPointsSolanaWallet(user) {
  if (!user.solanaAddress) return null;
  await ownerClient(user.suborgId);
  return user.solanaAddress;
}

export async function signPointsSolanaTransaction({ suborgId, solanaAddress }, address, transaction) {
  if (!pointsSolanaWalletEnabled) throw new Error('worm_solana_wallet_disabled');
  const { signPointsSolanaWalletTransaction } = await import('./pointsSolanaSigner.js');
  return signPointsSolanaWalletTransaction({ client: await ownerClient(suborgId), organizationId: suborgId,
    address, enrolledAddress: solanaAddress ?? null, transaction });
}

const AuthContext = createContext(null);
const signedOut = { loading: false, authenticated: false, user: null };
const offline = { ...signedOut };

export function PointsAuthProvider({ children, enabled }) {
  const [state, setState] = useState({ ...signedOut, loading: true });
  const refresh = useCallback(async (signal) => {
    try {
      const user = await solanaRequest('/solana/api/solana-auth/me', { signal });
      if (!signal?.aborted) setState(user.authenticated === true
        ? { loading: false, authenticated: true, user } : signedOut);
    } catch {
      if (!signal?.aborted) setState(signedOut);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    refresh(controller.signal);
    return () => controller.abort();
  }, [enabled, refresh]);

  async function logout() {
    await solanaRequest('/solana/api/solana-auth/logout', { body: {} });
    setState(signedOut);
    const oldBrowser = browser;
    const oldClient = indexedDbClient;
    browser = undefined;
    indexedDbClient = undefined;
    if (oldBrowser) await oldBrowser.logout().catch(() => {});
    if (oldClient) await oldClient.clear().catch(() => {});
  }

  const value = enabled ? { ...state, refresh, logout } : offline;
  return React.createElement(AuthContext.Provider, { value }, children);
}

export function usePointsAuth() {
  return useContext(AuthContext) ?? offline;
}

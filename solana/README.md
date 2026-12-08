# Pronos Devnet operator guide

The pilot runs a co-signed buy, finalize and claim sequence for one reviewed binary market
with two prefunded wallets. The program records test positions and pays claims in **test MXNP
on Solana Devnet**. The rehearsal replays reference prices and uses a simulated outcome.

| Path | What it is |
| --- | --- |
| `programs/pronos_tournament` | Anchor program: config, PDA vault, markets, positions, one-time quote receipts, `buy`, `finalize`, `claim`, `withdraw`, pause controls |
| `../frontend/api/_lib/worm-solana-quote.js` | Reviewed market record and digest, live/replay book loading, integer quote math, quote IDs and evidence digests |
| `client/src/program.js` | Instruction encoding, PDAs, account decoders, co-signed buy builder and buyer-side message check |
| `client/src/reconcile.js` | Rebuilds positions and payouts from finalized successful transactions and compares them with chain state |
| `client/bin/rehearsal.mjs` | Devnet rehearsal CLI that writes the proof record to `rehearsal/runs/` |
| `rehearsal/replay-1001.*` | Labeled **synthetic** replay book and the unreviewed market record template |

## Program rules

- Test MXNP and shares use 6 decimals. One share pays at most 1 test MXNP. Payout vectors use
  a 1,000,000 scale. The demo accepts binary payouts of 1 or 0.
- `buy` needs the buyer **and** the quote authority to sign the same transaction. The quote ID
  becomes a never-closed `QuoteReceipt` PDA, so a quote fills once. The program checks cutoff,
  expiry, side, the pinned reviewed-record digest, `fee == ceil(notional × fee_bps / 10,000)`,
  `total == notional + fee`, `0 < notional < shares`, the wallet cap and the per-side market cap.
- Solvency is enforced after every buy and withdrawal: the vault must hold at least the sum of
  `max(YES, NO)` for each open market plus the rounded-up unpaid claims of finalized markets.
  Simulated fees stay in the vault.
- `finalize` is signed by the separate resolution authority, only at or after the trading cutoff,
  and stores the payout vector and evidence digest. `claim` pays the exact owed amount to the
  holder's own token account once. Losers claim zero. Claims still work while buys are paused.
- Fee policy v1: 500 bps of notional, rounded up, zero claim fee. 100 YES at 0.60 debits
  60 + 3 = 63 test MXNP and pays 100 if YES wins.

## Pinned versions

Anchor 0.31.1 (`anchor-lang`, `anchor-spl`), `@solana/web3.js` 1.98.4, `@solana/spl-token` 0.4.14,
Node.js 22 or later. Build with **Agave 4.4.2** (`cargo-build-sbf` 4.5.0, platform tools v1.57) and
`--arch v3`. Devnet runs Agave 4.5 and rejects sBPF v0–v2 programs ("Detected sbpf_version
required by the executable which are not enabled"), including Solana Playground builds as of
December 2026. The 2.x CLI's platform tools are also too old for this Cargo.lock. Anchor 0.32
was tried first; its CPI path cannot run in the native `solana-program-test` harness used here.

## Devnet deployment

| | |
| --- | --- |
| Program ID | `FRpkfFXXLHqiqX7gXjcUqbbnLFfVYkyjkTFy8ZaGJAAJ` |
| Deploy signature | `2cYi9P2VtyS3EPGa2tuW2ZhtgneEbTEkFfmEEp2raDcBEGJrQGmmdtN3oVbfUM9zj5eKbuCqr9QZL4UC1wNmawXc` |
| Upgrade authority | `GYi5xGC8WmRXjqKvBzgrwkgLyNrBADJfSsSAPobXoTSq` |

## Tests

```bash
(cd solana && cargo test -p pronos_tournament)
(cd solana/client && npm ci && npm test)
```

The Rust flow test covers the two-wallet buy-to-claim loop, quote replay, missing co-signer,
wrong fee, wallet cap, expiry, stale record digest, pause, cutoff, early or unauthorized or
non-binary finalization, withdrawal into reserves, exact winning and losing claims, duplicate
claim, and an insolvent buy.

## Devnet rehearsal

On a machine with Devnet access and the pinned toolchain:

```bash
cd solana
# Agave 4.4.2: sh -c "$(curl -sSfL https://release.anza.xyz/v4.4.2/install)"
solana config set --url devnet --keypair <funded deployer keypair>
cargo build-sbf --arch v3 --manifest-path programs/pronos_tournament/Cargo.toml
solana program deploy target/deploy/pronos_tournament.so \
  --program-id target/deploy/pronos_tournament-keypair.json   # keep this key and the upgrade authority backed up

cd client && npm ci
node bin/rehearsal.mjs keys        # Check the expected signer files in the private rehearsal directory.
# A separate Devnet program ID may generate its own rehearsal signers.
node bin/rehearsal.mjs review --reviewer <name> --condition <condition-id> \
  --outcomes "<outcome 0>|<outcome 1>" --yes-index <0|1> --payouts <a>,<b> --kickoff <ISO time>
node bin/rehearsal.mjs run --cutoff-minutes 5
```

`review` archives the source evidence and the reviewer's mapping. Setup derives
canonical SPL associated token accounts for both buyer wallets and uses one
six-decimal test MXNP mint. The program vault is a separate PDA, with the
config PDA as its token authority.

Each signed transaction is saved privately before submission. Reuse the
same rehearsal directory and rerun the same command after an interruption.
The CLI checks finalized signature history and rebroadcasts the same signed
bytes when needed. It verifies the on-chain state before replacing an expired
transaction. If a killed process left `rehearsal.lock`, confirm the recorded
PID has stopped before removing that lock. Keep all key files and the journal
private. Only the proof file is designed to be shared.

The CLI checks the Devnet genesis, executable program, config, mint, vault,
both associated token accounts, authorities, market PDA, and reviewed record
digest. On the existing public program, it requires the intended role keys
for the configured Devnet authorities. For a separately authorized deployment,
set `PRONOS_TOURNAMENT_PROGRAM_ID` explicitly. Setup funds only shortfalls,
using current Devnet rent for the required accounts and a fee reserve.
An initialized config from another rehearsal requires a separate deployment.

Individual commands include `setup`, `transfer-check`,
`buy --wallet a --side yes --shares 100`, `pause`, `unpause`, `finalize`,
`claim --wallet a`, and `reconcile`. When deliberately making a second
manual buy with the same arguments or another pause after unpausing it, use a
new `--operation-id`. Reuse the same ID when retrying that manual action.

## SOL $50 tournament rehearsal

The rehearsal targets the $50 contract within the full SOL event. It verifies the upstream
market and condition IDs and the YES/NO mapping. It uses a synthetic book and a separately
labeled simulated winner, with test MXNP only.

With the authorized role key files in `PRONOS_REHEARSAL_DIR/keys`, run
from `solana/client`.

```bash
node bin/rehearsal.mjs keys --scenario sol-50
node bin/rehearsal.mjs review --scenario sol-50 --reviewer "<reviewer>" --simulate-winner yes
node bin/rehearsal.mjs run --scenario sol-50 --cutoff-minutes 5 --proof-file <proof.json>
```

The cutoff is measured from the finalized Devnet clock when the market is
created. Leave enough time for both finalized buys and the two pre-cutoff
diagnostics. Settlement requires both buys and their exact quote receipts.
`run` verifies the signed SPL transfer round trip, early-finalize and
market-pause rejections, final payout, both claims, duplicate rejection with
zero token movement, and final vault and wallet balances. The SOL rehearsal
pauses only its own market. The proof includes finalized signatures and slots.
If the cutoff passes before a required pre-cutoff step, the run cannot prove
that step after the fact. Retain the journal for recovery review.

## Browser rehearsal

Run `npm run demo` from the repository root for the local browser walkthrough. See the
[hackathon guide](../HACKATHON.md#try-the-standalone-demo) for the walkthrough steps.

## Devnet operator app

`npm run devnet` starts the Solana app on `127.0.0.1`. Pass `-- --port 0` to choose an available
port. The operator app uses its own Solana wallet session and reads the frozen catalog by default.
Sign in with an enrolled Turnkey account, then open `/solana/admin` to browse events and contracts,
manage featured markets and inspect the Devnet catalog. The server verifies admin access separately
from browser navigation. The offline demo uses a separate simulated session.

For an authorized Devnet operator rehearsal, supply the following settings in the runner's environment.

| Setting | Purpose |
| --- | --- |
| `SOLANA_SESSION_SECRET` | Dedicated random session signing secret of at least 32 characters. |
| `WORM_TOURNAMENT_TURNKEY_TEST_ACCOUNTS` | JSON array of enrolled accounts, with `email`, `suborgId`, `solanaAddress`, `sessionProfileId`, `apiPublicKey`, `apiPrivateKey` and optional `username`. |
| `WORM_TOURNAMENT_TURNKEY_ENROLLMENT_ENABLED` and `WORM_TOURNAMENT_TURNKEY_ENROLLMENT` | Optional one-time wallet approval. Enable with `true` and supply JSON with the dedicated `parentOrgId`, `profileId`, `apiPublicKey`, `apiPrivateKey`, `cookieKey` and an `accounts` array. Each approval account specifies `email`, `suborgId`, `walletId` and `ownerUserId`. Add the confirmed Solana address to the enrolled accounts used for sign-in. |
| `SOLANA_ADMIN_EMAILS` | Comma-separated subset of enrolled operator emails. |
| `SOLANA_CATALOG_DATABASE_URL` | Dedicated database for featured-market settings. Apply [`catalog-admin.sql`](catalog-admin.sql) first. |
| `WORM_REDIS_REST_URL` and `WORM_REDIS_REST_TOKEN` | Optional shared catalog cache and provider request budget. The default cache namespace is `pronos-solana`. |
| `WORM_SOLANA_DEMO_EXECUTION_ENABLED` | Set to `true` to enable the Devnet execution API. |
| `WORM_SOLANA_DEMO_DEPLOYMENT` | Pinned deployment JSON. The CLI at `client/bin/preview-config.mjs` exports the rehearsal configuration and `client/bin/devnet-catalog.mjs manifest` can add the provisioned Devnet catalog. |
| `WORM_SOLANA_DEMO_RPC_URL` and `WORM_SOLANA_DEMO_QUOTE_SECRET_KEY` | Devnet RPC and the dedicated quote-authority signer. The signer must match the pinned deployment. |
| `WORM_SOLANA_DEMO_REDIS_REST_URL` and `WORM_SOLANA_DEMO_REDIS_REST_TOKEN` | Optional dedicated operation-store credentials. Required for execution if the catalog cache credentials are absent. |
| `DYNEROX_API_KEY` | Optional Stage API key for non-executable funding estimates. |

Store credentials outside version control. The bundled replay and provisioned account receipts are
historical. A new execution rehearsal needs an approved open cycle, enrolled test wallets and test
funds. The $50 contract is the sample trade in `npm run demo` and its Devnet receipts are historical. Run `npm run demo` to evaluate the browser walkthrough without operator credentials.

## Live-data pilot

See [PILOT.md](PILOT.md) for live market screening, settlement evidence, finalized capture
and cutoff standings.

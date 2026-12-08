# Pronos on Solana

Both demo videos are available in our Solana Perps and Prediction Markets hackathon submission.

Pronos makes prediction markets accessible to Latin American users with a Spanish interface and prices
shown in Mexican pesos (MXN). Solana gives us low-cost transactions for small positions and verifiable
trade and payout receipts. Our next milestone is an on-chain order book that matches users with one another.

We built and deployed an Anchor program on Devnet and built a walkthrough covering funding, trading
and withdrawals. A funded test vault supplied liquidity for the pilot. Our planned Solana launch
settles trades in **USDC** and displays the MXN equivalent. The Devnet rehearsal used **test MXNP**.

## Try the standalone demo

Run this from the repository root with Node.js 22 or newer and npm installed.

```sh
npm run demo
```

Open the printed `/solana/` address, usually `http://127.0.0.1:4173/solana/`. The command installs the
frontend dependencies. The walkthrough uses a sample account, prices and balances.

1. Choose **Iniciar sesión**, then **Entrar a la demo**. This opens a sample account without an email, access code or API key.
2. Open **Cartera de demo**, approve the sample wallet and choose **Agregar pesos con Apple Pay**.
   Use a fictional name and CURP such as `DEMO000000MDFXXX00` in the identity walkthrough.
3. Open **¿Qué precio alcanzará Solana en 2026?** and choose **Baja a 50**. Buy or sell an outcome on
   the market page. Open **Portafolio** to review your position.
4. Open **Cartera de demo** and try the SPEI withdrawal using the sample account. Select
   **Reiniciar simulación** to repeat the walkthrough.

## On-chain evidence (Solana Devnet)

The operator CLI ran a two-wallet buy, finalize and claim sequence on the $50 SOL market in cycle 1051.
Both wallets used test MXNP. The market used a replay quote and a simulated YES result. Post-run
reconciliation matched positions and payouts to the finalized transactions.

| Step | Evidence |
| --- | --- |
| Deployed program | [`FRpkfFXX…GJAAJ`](https://explorer.solana.com/address/FRpkfFXXLHqiqX7gXjcUqbbnLFfVYkyjkTFy8ZaGJAAJ?cluster=devnet) |
| Deployment transaction | [`2cYi9P2V…mawXc`](https://explorer.solana.com/tx/2cYi9P2VtyS3EPGa2tuW2ZhtgneEbTEkFfmEEp2raDcBEGJrQGmmdtN3oVbfUM9zj5eKbuCqr9QZL4UC1wNmawXc?cluster=devnet) |
| Create market | [`GnmaHq2n…`](https://explorer.solana.com/tx/GnmaHq2ncYoX7eSV3rwg29wnT1Hzj83pGMbX7grUqVuNPgHBTnnLc86NTDz2XAzb5Hg8sCBxyEd2x9G7svMktKh?cluster=devnet) |
| Buy 100 YES · 77.70 test MXNP | [`4DKykmZY…`](https://explorer.solana.com/tx/4DKykmZYwpNvzmBtqbAsZCH7XLNPgpQzHTKUzJoJT77if2AhhFBEtSWQFxPqgUbjMduarazXsbWcqAsebYrfmznt?cluster=devnet) |
| Buy 100 NO · 28.35 test MXNP | [`4DGjamzk…`](https://explorer.solana.com/tx/4DGjamzkB5K7fmBGCjM7PkRrirDw53b5jaTxiPu8JTeu9bPV9wnGbRqdpefAFc5As9XKEHch8GWXxk82Kpf46LNc?cluster=devnet) |
| Finalize with the simulated YES result | [`i2SwYT1J…`](https://explorer.solana.com/tx/i2SwYT1J8victZtN6Yv61MZQYTmP4B2ri9XeEqkzkjqLjHdGqXrS4nJgn2F8GRJST5cb1fcd1pY3vtL7naczT76?cluster=devnet) |
| Claim A · 100.00 test MXNP | [`3m8wV9qL…`](https://explorer.solana.com/tx/3m8wV9qL9Wo92M5vXNiJC4yp5kaTMaVH3ajD9GRQFL93YvaR55y88Brep1qvJjCswkZggdvMVyrdQxNmUBXsJVMD?cluster=devnet) |
| Claim B · 0.00 test MXNP | [`4GEHmayk…`](https://explorer.solana.com/tx/4GEHmayk3PjhnGovtbWNbQB46kCfuMeSfiedAFZkUvXxACvRAz1ufkYEsBAWpehTa3B8WpoqSA85ECMsWZQmjVq3?cluster=devnet) |

The team also provisioned [211 market accounts in cycle 3000](frontend/api/_lib/worm-devnet-catalog.data.js).
The [Rangers vs. Red Wings account history](https://explorer.solana.com/address/GrECgL6Ey9WfSUrkjK2QB468Paq7wMymw6S1sW9RCurj?cluster=devnet)
shows a `create_market` example. The [full rehearsal record](solana/rehearsal/runs/devnet-sol50-cycle1051-2026-12-05.json)
and [operator guide](solana/README.md) include the detailed evidence and replay commands.

## What we built during the hackathon

- [Solana Anchor program](solana/programs/pronos_tournament) for signed quotes, positions, settlement,
  and claims. The pilot vault tests payout solvency and exposure caps, with a 5% pilot fee in the quote.
- [Spanish market discovery](frontend/api/worm-preview.js) groups individual contracts under each
  event and uses Worm as a source for the catalog and reference prices.
- [Local walkthrough](frontend/app/demo) and [Devnet operator CLI](solana/client/bin) for the pilot.
  The existing Pronos interface and email login predate the hackathon.

## Tests

```sh
(cd solana && cargo test -p pronos_tournament)
(cd solana/client && npm ci && npm test)
(cd frontend && npm ci && npm test)
```

For the browser walkthrough, keep `npm run demo` running, install Chromium with
`(cd frontend/app && npx playwright install --only-shell chromium)`, then run
`node frontend/app/tests/solana-judge.browser.mjs`. Pass the printed origin if you changed the port.

## Pilot limits

- The browser walkthrough simulates identity, funding, trading and withdrawal with sample data.
- Devnet execution used test funds. The full buy-to-claim rehearsal covers one market. The 211
  catalog accounts show provisioning.
- The user-to-user order book and USDC settlement are planned for the Solana launch.

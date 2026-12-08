# Pronos-Solana-Tournament

Start with [the hackathon guide](HACKATHON.md) for what we built, how to run the tests, and the Devnet transaction receipts.

A Spanish-first prediction-market demo using Worm market data and Solana Devnet.
The commit history starts with the existing Pronos app and records the tournament milestones from December 1–8, 2026.

The submission includes the application source, Solana program, test fixtures, and rehearsal tooling.
The browser recording mode uses a protected preview with separate environment configuration.

## Try the local demo

With Node.js 22 or newer and npm installed, run this from the repository root.

```sh
npm run demo
```

Open the printed `/solana/` address, usually `http://127.0.0.1:4173/solana/`. The command installs the
frontend dependencies and starts the app and its local API. Choose **Iniciar sesión** and then **Entrar
a la demo** to use a sample account without credentials. The app uses sample market data and simulates
wallet approval, funding, trading and SPEI withdrawals. See the [walkthrough](HACKATHON.md#try-the-standalone-demo).

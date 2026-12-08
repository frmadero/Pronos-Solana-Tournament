# Pronos on Solana

The hackathon submission includes two demo videos. The [hackathon guide](HACKATHON.md)
includes the walkthrough and Devnet transaction receipts.

Pronos is a Spanish-first prediction market for Latin America. This hackathon entry demonstrates
market discovery, trading and a Solana Devnet liquidity pilot. Our next milestone is an on-chain
order book that matches users with one another. The planned Solana launch settles trades in USDC
and displays amounts in Mexican pesos (MXN).

## Run the demo

With Node.js 22 or newer and npm installed, run this from the repository root.

```sh
npm run demo
```

Open the printed `/solana/` address and choose **Iniciar sesión** and then **Entrar a la demo**.
The walkthrough runs with sample accounts, prices and balances.

## Devnet source and operator tools

The repository includes the Anchor program, the Devnet rehearsal CLI and public transaction receipts.
The standalone Devnet app also keeps the Solana market administration panel and the server-side account
checks, catalog storage and transaction services it uses. See the [operator guide](solana/README.md).

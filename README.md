# ZeroSpend — Pay with Any Token

**A Payout Feature where merchants price in Naira and customers pay with whatever token they hold.**

Merchants price in their own currency (NGN ). Customers pay with whatever token they hold — not only stablecoins. ZeroSpend quotes the live rate, checks that the token has enough liquidity to swap, and settles to the merchant in USDC with Coingecko APi

## The Problem

Today, paying with crypto means the merchant and customer must agree on a single asset (usually a stablecoin). Customers holding SOL, USDT, or long-tail SPL tokens are stuck, and merchants are forced to price in USD. This creates friction at checkout and excludes most holders from spending.

## What ZeroSpend Does

1. **Merchant prices in their own currency** — NGN
2. **Customer pays with any token** — SOL, USDC, USDT, or any SPL token.
3. **Live quote** — the app fetches the onchain token price and converts across fiat currencies in real time.
4. **Liquidity check** — before quoting, the app verifies the token has enough pool liquidity to swap into USDC.
5. **Settlement in USDC** — the merchant always receives USDC, regardless of what the customer paid with.

## Data Sources

- **Onchain token prices** — live prices for SPL tokens.
- **Simple price across fiat currencies** — conversion across EUR, GBP, CAD, AUD, MYR, NGN and PHP.
- **Pool liquidity** — liquidity checks to guarantee a token can be swapped to USDC before a quote is shown.

## Features

- Solana Pay checkout flow
- Multi-currency merchant pricing (7 fiat currencies)
- Pay with any SPL token (not just stablecoins)
- Live rate quoting with liquidity validation
- USDC settlement to merchants
- Self-custody wallet, Naira on/off-ramp via Bitnob virtual accounts, and transaction history

## Tech Stack

- **Frontend:** React + TypeScript + Vite
- **Chain:** Solana (SPL tokens, Solana Pay)
- **Backend:** Node.js (Express) — ZeroSpend API
- **Data:** Jupiter / CoinGecko prices, onchain liquidity

## Maintenance mode

Maintenance mode is controlled by the deployment environment and has no public toggle. An admin with access to the deployment settings can set `VITE_MAINTENANCE_MODE=true` and redeploy to show the maintenance screen. Set it to `false` or remove it and redeploy to restore the wallet.

## License

Built for a hackathon submission.

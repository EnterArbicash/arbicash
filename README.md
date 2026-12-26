# Arbicash

![Two price lines behind a mountain range](web/img/share.jpg)

The same Robinhood stock token often has two prices on Robinhood Chain, one in each pool. Arbicash finds those gaps and
closes one in a single transaction, with money borrowed and repaid inside that transaction.

[arbicash.de](https://arbicash.de) · [Open the app](https://arbicash.de/app) · [Dashboard](https://arbicash.de/dashboard) · [Proof](https://arbicash.de/proof) · [X](https://x.com/EnterArbicash)

## Where it stands

- The engine is live on Robinhood Chain (4663) since December 26, 2026, at
  [`0x8BC5DE7081c9b856007349fD881d8200EF4FD548`](https://robinhoodchain.blockscout.com/address/0x8BC5DE7081c9b856007349fD881d8200EF4FD548).
  Its source is an [exact match on Sourcify](https://repo.sourcify.dev/4663/0x8BC5DE7081c9b856007349fD881d8200EF4FD548).
- It is new. The [Proof page](https://arbicash.de/proof) reads its record from the chain each time you open it.
- **There has been no outside audit.**
- **$ARBICASH** launched on [Pons](https://ponsfamily.com/launchpad/0xd23663bfbee5e5cc2bc528b874994d9bbd05c78d) on December 26, 2026, at
  [`0xD23663bfBeE5e5cc2bc528b874994D9bbD05c78d`](https://robinhoodchain.blockscout.com/token/0xD23663bfBeE5e5cc2bc528b874994D9bbD05c78d). A token with any
  other address is not ours. The engine does not use it, and holding it gives no share of the fees and no say over the contract.
- Most gaps are smaller than the pool fees, so most of the time there is no cycle worth running. The app says so and
  will not send one that loses money.

## How a cycle works

1. **Borrow.** The cheap pool hands over the stock before it is paid.
2. **Sell.** A dearer pool buys that stock at its higher price.
3. **Repay.** The first pool gets exactly what it is owed.
4. **Keep.** 90% of the profit goes to the caller and 10% to the treasury. If there is no profit, everything reverts and
   the caller has spent only gas.

The engine asks for no token approval, holds nothing between transactions and cannot be upgraded. Its owner can pause it
and can set the fee, never above 20% of the profit. [contracts/README.md](contracts/README.md) has the full list of what
the owner can and cannot do.

## What is in here

| folder | what |
|---|---|
| `contracts/` | the engine, its tests and the deploy script |
| `web/` | the site and the app: static files and ES modules, no build step |
| `web/dashboard.html` | every stock on one screen: the profit curve, how far each one is from paying, and a terminal. All of it is read from the chain while the page is open |
| `web/js/engine/` | the client that reads the pools and asks the engine for quotes |
| `web/api/` | the relay that carries read requests from the browser to the chain. It refuses anything that sends a transaction |
| `android/` | the Android app: the same web app inside the APK, with chain reads done natively |
| `tools/` | the local server, the checks, and the code that makes the mountain range |

## Run it

Needs Node.

```bash
node tools/dev.mjs
```

The site is then on http://localhost:6180. With it running, in a second terminal:

```bash
node tools/check.mjs
```

## Watch for a cycle that pays

```bash
node tools/watch.mjs
```

It reads every route every 15 seconds and tells you when the best size of one would leave you something after the pool
fees, our fee and the gas. It holds no key and sends nothing: you open the app and sign. Expect it to be quiet.

## Test the engine

Needs [Foundry](https://getfoundry.sh).

```bash
cd contracts && forge test
```

58 tests run offline: unit, fuzz and invariant tests. Four more run against a copy of the real chain and are skipped here;
[contracts/README.md](contracts/README.md) explains how to run them.

## Check the live contract yourself

Build the code from this source and compare it with the code on the chain:

```bash
cd contracts && forge script script/Runtime.s.sol:Runtime
cast code 0x8BC5DE7081c9b856007349fD881d8200EF4FD548 --rpc-url https://rpc.mainnet.chain.robinhood.com > out/live.hex
diff <(tr -d '\n' < out/live.hex) <(tr -d '\n' < out/arbicash-runtime.hex) && echo same
```

## The Android app

`android/build.sh` builds and signs the APK with the Android SDK tools alone. A build you make yourself is signed with your
own key, so it will not install over the one from arbicash.de. The SHA-256 of the released file is on the
[Proof page](https://arbicash.de/proof).

## The look

- `tools/scene/` makes the mountain range from nothing: `terrain.c` grows and erodes it, `render.py` renders it in Blender,
  `grade.py` adds the sky.
- The two colours carry data. Green is always the cheapest pool, orange always the dearest.
- `web/js/open.js` plays the opening each time the front page is opened, and must load after `base.css`, or Chrome drops
  the page transitions.
- Everything stays readable with reduced motion.

## Credits

The engine's logic comes from ArbiStocks, by the same team. [forge-std](https://github.com/foundry-rs/forge-std) is
included under its own licences. The Android robot is modified from work created and shared by Google and used under the
[Creative Commons 3.0 Attribution License](https://creativecommons.org/licenses/by/3.0/). Company names and logos belong
to their owners, who have no part in this project.

## Licence

The Solidity files in `contracts/src`, `contracts/script` and `contracts/test` are MIT, as their headers say. No licence
has been chosen for the rest yet.

Nothing here is financial advice. Running a cycle costs gas and may earn nothing.

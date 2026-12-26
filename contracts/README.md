# Arbicash engine

`src/Arbicash.sol` is the whole protocol: one contract, no proxy, no upgrade path. It closes price gaps between the
Uniswap v3 pools that trade the same Robinhood stock token on Robinhood Chain (4663), in one transaction, with no
capital from the caller.

- **Derived from ArbiStocks.** The code is the ArbiStocks engine under a new name, with the same interface and the same
  logic. Deploying it gives a new address, with an owner and a treasury you choose.
- **Not audited.** Nobody outside the project has reviewed it. The tests below are ours.
- **Deployed on December 26, 2026.** `deployments.json` has the address, and the source is on Sourcify as an exact match.
  The site and the Android app from 1.0.4 use it. A later deploy needs the changes in the last section again.
- **Not all of it is ours.** The Uniswap v3 factory, USDG, WETH and the stock tokens in `script/Mainnet.sol` are public
  infrastructure. The real pools live there, so a new engine has to use them.

## What it does

`arb(pools, start, amountIn, minProfit, to, deadline)` runs a cycle of 2 to 4 pools that starts and ends in USDG or
WETH. It checks that the factory made every pool and that every other token runs Robinhood's stock token code, borrows
`amountIn` from the first pool, trades through the rest, repays, and splits what is left: 10% to the treasury, the rest
to `to`. If `to` would receive less than `minProfit`, or the cycle loses, everything reverts and the caller has spent
only gas. The engine holds nothing between transactions.

`quote` and `quoteMany` run the same cycle and undo it, so a quote is exact for the block it ran on.

The owner can pause `arb`, set the fee (never above 20% of the profit), move the treasury, allow another token code
hash, send on tokens that reached the engine by mistake, and hand ownership over in two steps. The owner cannot upgrade
the code or touch a caller's funds.

Limits:

- Profit is not guaranteed, and may be nothing. Another bot can close a gap first; then the cycle reverts.
- The code hash proves that a token runs Robinhood's proxy code, not who deployed it.
- The profits in the fork test come from a gap the test makes itself. They say nothing about earnings.

## Test

Needs Foundry and node. forge-std is included in `lib/`; forge fetches the Solidity 0.8.28 compiler the first time.

```bash
forge test
```

58 tests run offline: 52 unit, 2 fuzz (512 runs each) and 4 invariants (128 runs of 64 calls each). The 4 tests in
`test/ArbicashFork.t.sol` need a copy of the real chain and are skipped here. The rehearsal runs them.

## Rehearse

```bash
REHEARSE=1 ./deploy.sh
```

This runs the whole deploy against a copy of the chain on this computer, with a test account that has test money. It
asks the same questions, then runs real cycles through the real NVDA pools on the copy. Nothing is sent to Robinhood
Chain. The result goes to `out/rehearsal.json`.

The copy reads a lot from the public node. After a few rehearsals in a row the node limits this computer for some
minutes and the script stops with "no answer". Wait, then try again.

## Deploy

Do this yourself, in your own Terminal. **Never paste a private key into a chat, a website, a file in this project or
the command line.** It belongs in an encrypted keystore, which Foundry keeps outside this project in
`~/.foundry/keystores`.

1. Make the keystore, one of these two ways. Pick any name; `arbicash` is an example.

   A brand-new key (recommended, because it has never been anywhere else):

   ```bash
   cast wallet new ~/.foundry/keystores arbicash
   ```

   Or a key you already have. It asks for the key and shows nothing while you paste:

   ```bash
   cast wallet import arbicash --interactive
   ```

   Back up the keystore file and its password. Without both, a new key is lost for good.

2. Send a little ETH on Robinhood Chain to its address. The rehearsal prints the current cost; the script wants twice
   that.

3. Deploy:

   ```bash
   ./deploy.sh arbicash
   ```

It runs the tests, asks for the password to learn the address, and asks for the **owner** and the **treasury**. Press
Return to use the deployer, or better, give two different addresses you control. Then it shows the plan and the cost,
and sends only after you type `deploy` and the password again. Afterwards it reads the engine back, checks that the
code on chain is byte for byte this build, and writes `deployments.json`.

It also publishes the source on Sourcify, where anyone can read it. `SKIP_VERIFY=1 ./deploy.sh arbicash` does not.

If it stops after sending, look up the deployer on https://robinhoodchain.blockscout.com before you run it again.

## Change the site after another deploy

This was done for the engine in `deployments.json`. The site and the Android app keep using that one until all of this is
done again:

| where | what |
|---|---|
| `web/js/engine/config.js` | `ENGINE.address` and `ENGINE.block` from `deployments.json`; the replaced engine goes to `EARLIER`, which `/proof` lists |
| `web/js/engine/engine-code.js` | the new runtime, from `out/arbicash-runtime.hex`, with its size and code hash |
| `web/index.html` | "Whose engine is this?" gives the date of the deploy; the first risk speaks of what people have earned so far |
| `web/terms.html` | the name of the engine contract |
| `README.md` in the project root | the date of the deploy |
| `web/proof.html` | the date in "The engine before this one"; its record starts again from zero |
| Android | a new version, because the engine address is inside the APK, and its new hash on `/proof` |

`web/js/engine/abi.js` stays as it is as long as the interface does not change.

## Files

| file | what |
|---|---|
| `src/Arbicash.sol` | the engine |
| `src/ArbiStocks.sol` | the source of the earlier engine, whose cycles `/proof` still lists |
| `test/Arbicash.t.sol`, `test/Invariant.t.sol`, `test/mocks/` | the offline tests |
| `test/ArbicashFork.t.sol` | the tests against real pools |
| `script/Mainnet.sol` | the public addresses the engine is built against, and the starting fee |
| `script/Runtime.s.sol` | writes the runtime code this build produces |
| `script/examples.mjs` | runs 24 example cycles on a local copy of the chain and writes `EXAMPLES.md`, which is a simulation |
| `script/rpc-local.mjs` | carries requests to the node, for networks where its name does not resolve |
| `deploy.sh` | the deploy and its rehearsal |

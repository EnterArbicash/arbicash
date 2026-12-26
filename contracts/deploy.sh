#!/usr/bin/env bash
# Puts a new Arbicash engine on Robinhood Chain (4663). Run it yourself, in your own Terminal:
#
#   ./deploy.sh <keystore-name>      a keystore you made with cast, see README.md
#   REHEARSE=1 ./deploy.sh           the whole thing on a local copy of the chain, with a test account: costs nothing
#
# Your private key is never an argument, a variable or a file here. cast asks for the keystore password itself, once to
# learn the address and once to sign. Nothing is sent until you type deploy.
#
#   SKIP_VERIFY=1    do not publish the source on Sourcify
#   REDEPLOY=1       deploy although deployments.json already records an engine
set -euo pipefail
cd "$(dirname "$0")"
say() { printf '%s\n' "$*"; }
die() { printf '\nSTOP: %s\n' "$*" >&2; exit 1; }
num() { python3 -c 'import sys; print(eval(sys.argv[1], {"__builtins__": {}}, {"max": max}))' "$1"; } # arithmetic on numbers checked below
uint() { [[ "$1" =~ ^[0-9]{1,40}$ ]] || die "the node gave '$1' where a number was expected"; }
const() { # name: its value in script/Mainnet.sol
  local v; v="$(sed -nE "s/.*constant $1 = (0x[0-9a-fA-F]+|[0-9]+);.*/\1/p" script/Mainnet.sol)"
  [ -n "$v" ] || die "script/Mainnet.sol has no $1"; printf %s "$v"
}
for t in forge cast node python3; do command -v "$t" >/dev/null || die "$t is not installed"; done

NAME="${1:-}"; OUT=deployments.json; WORK="$(mktemp -d "${TMPDIR:-/tmp}/arbicash.XXXXXX")"; PIDS=""
trap 'for p in $PIDS; do kill "$p" 2>/dev/null || true; done' EXIT
port() { python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])'; }
up() { # url: waits about two minutes, because the node answers late when it is limiting requests
  local end=$((SECONDS + 120))
  while [ $SECONDS -lt $end ]; do [ "$(cast chain-id --rpc-url "$1" 2>/dev/null </dev/null)" = 4663 ] && return; sleep 0.5; done
  tail -n 3 "$WORK/forwarder.log" >&2; die "no answer from chain 4663. Wait ten minutes and try again (logs in $WORK)"
}

if [ -n "${REHEARSE:-}" ]; then
  OUT=out/rehearsal.json; mkdir -p out; rm -f "$OUT"
else
  [[ "$NAME" =~ ^0x|^[0-9a-fA-F]{64}$ ]] && die "that looks like a key. Never type a key into a command: treat it as leaked and use another."
  [[ "$NAME" =~ ^[A-Za-z0-9._-]+$ ]] || die "usage: ./deploy.sh <keystore-name>"
  [ -f "$HOME/.foundry/keystores/$NAME" ] || die "no keystore with that name. README.md shows how to make one."
  [ ! -f "$OUT" ] || [ -n "${REDEPLOY:-}" ] || die "$OUT already records an engine. REDEPLOY=1 makes another one."
fi

# ---- the chain
P="$(port)"; RPC="http://127.0.0.1:$P"
if [ -n "${REHEARSE:-}" ]; then export PACE_MS=60 CONCURRENCY=4; fi # a fork reads a lot, slot by slot
PORT="$P" node script/rpc-local.mjs >"$WORK/forwarder.log" 2>&1 & PIDS="$!"
up "$RPC"; NODE="$RPC" # the real chain, also in a rehearsal
if [ -n "${REHEARSE:-}" ]; then
  P="$(port)"; anvil --fork-url "$RPC" --chain-id 4663 --port "$P" --retries 20 --timeout 60000 --no-storage-caching >"$WORK/anvil.log" 2>&1 & PIDS="$PIDS $!"
  RPC="http://127.0.0.1:$P"; up "$RPC"
  say "REHEARSAL on a local copy of the chain. Nothing reaches Robinhood Chain."
fi
say "chain 4663, block $(cast block-number --rpc-url "$RPC" </dev/null)"

# ---- tests and the build
say "running the tests"; forge build >"$WORK/build.log" 2>&1 || { tail -20 "$WORK/build.log"; die "the build failed"; }
forge test >"$WORK/tests.log" 2>&1 </dev/null || { tail -40 "$WORK/tests.log"; die "tests failed. Nothing was sent."; }
tail -1 "$WORK/tests.log"
forge script script/Runtime.s.sol:Runtime >"$WORK/runtime.log" 2>&1 </dev/null || die "could not build the runtime (log in $WORK)"
RUNTIME="$(cat out/arbicash-runtime.hex)"

# ---- who
if [ -n "${REHEARSE:-}" ]; then
  FROM="$(cast rpc eth_accounts --rpc-url "$RPC" </dev/null | python3 -c 'import json, sys; print(json.load(sys.stdin)[0])')"; SIGN=(--unlocked --from "$FROM")
else
  say "unlocking $NAME to read its address"; FROM="$(cast wallet address --account "$NAME")"; SIGN=(--account "$NAME" --from "$FROM")
fi
FROM="$(cast to-check-sum-address "$FROM")"
address() { # prompt: prints a checksummed address, or the deployer when left empty
  local a c; read -r -p "$1 [$FROM]: " a || true; a="${a:-$FROM}"
  [[ "$a" =~ ^0x[0-9a-fA-F]{40}$ ]] || die "not an address: $a"
  c="$(cast to-check-sum-address "$a")"
  [ "$a" = "$c" ] || [ "$a" = "$(printf %s "$a" | tr 'A-F' 'a-f')" ] || die "$a has a typo: its capital letters do not match"
  [ "$c" != 0x0000000000000000000000000000000000000000 ] || die "the zero address cannot hold this"
  printf %s "$c"
}
say ""; say "The owner can pause the engine, change the fee (never above 20%) and the treasury. The treasury receives the fee."
OWNER="$(address "owner   ")"; TREASURY="$(address "treasury")"

# ---- cost, asked of the real chain: only its node knows its gas price and the data fee inside the gas
FACTORY="$(const FACTORY)"; USDG="$(const USDG)"; WETH="$(const WETH)"; HASH="$(const STOCK_CODEHASH)"; FEE="$(const FEE_BPS)"
ARGS="$(cast abi-encode 'c(address,address,address,bytes32,address,address,uint16)' "$FACTORY" "$USDG" "$WETH" "$HASH" "$OWNER" "$TREASURY" "$FEE")"
INIT="$(forge inspect src/Arbicash.sol:Arbicash bytecode)${ARGS#0x}"
NONCE="$(cast nonce "$FROM" --rpc-url "$RPC" </dev/null)"; PENDING="$(cast nonce "$FROM" --block pending --rpc-url "$RPC" </dev/null)"; uint "$NONCE"
[ "$NONCE" = "$PENDING" ] || die "this account has transactions waiting. Let them land first."
GAS="$(cast estimate --from "$FROM" --rpc-url "$NODE" --create "$INIT" </dev/null)" || die "the chain refused a trial run of the deploy"
PRICE="$(cast gas-price --rpc-url "$NODE" </dev/null)"; BALANCE="$(cast balance "$FROM" --rpc-url "$RPC" </dev/null)"; uint "$GAS"; uint "$PRICE"; uint "$BALANCE"
COST="$(num "$GAS * $PRICE")"

say ""; say "THE PLAN"
say "  contract   Arbicash, $(((${#RUNTIME} - 2) / 2)) bytes, no proxy, no outside audit"
say "  deployer   $FROM (nonce $NONCE)"
say "  owner      $OWNER"
say "  treasury   $TREASURY"
say "  fee        $((FEE / 100))% of the profit of a cycle that pays"
say "  cost       about $(cast from-wei "$COST") ETH ($GAS gas), balance $(cast from-wei "$BALANCE") ETH"
if [ -n "${REHEARSE:-}${SKIP_VERIFY:-}" ]; then say "  source     stays private"; else say "  source     will be PUBLISHED on Sourcify, for anyone to read (SKIP_VERIFY=1 to keep it private)"; fi
[ "$OWNER" != "$TREASURY" ] || say "  WARNING    owner and treasury are the same address: one lost key loses both"
[ "$OWNER" = "$FROM" ] || say "  WARNING    the owner is not this account. A wrong owner address cannot be corrected: check that you hold its key"
[ "$(num "$BALANCE >= 2 * $COST")" = True ] || die "the deployer should hold at least twice the cost. Nothing was sent."
say ""; read -r -p "type deploy to send it: " YES || true
[ "${YES:-}" = deploy ] || { say "nothing was sent"; exit 0; }

# ---- send, then trust only what the chain says
cast send --rpc-url "$RPC" "${SIGN[@]}" --json --timeout 180 --create "$INIT" >"$WORK/receipt.json" || die "the send did not finish. Look up $FROM on https://robinhoodchain.blockscout.com before trying again: if its nonce moved past $NONCE, it was sent."
read -r ENGINE TX BLOCK STATUS USED <<<"$(python3 -c 'import json, sys; r = json.load(open(sys.argv[1])); n = lambda x: int(str(x), 0); print(r["contractAddress"], r["transactionHash"], n(r["blockNumber"]), n(r["status"]), n(r["gasUsed"]))' "$WORK/receipt.json")"
[ "$STATUS" = 1 ] || die "the transaction failed: $TX"
ENGINE="$(cast to-check-sum-address "$ENGINE")"
get() { cast call "$ENGINE" "$1" --rpc-url "$RPC" </dev/null | awk '{print $1}'; }
is() { [ "$(printf %s "$2" | tr 'A-F' 'a-f')" = "$(printf %s "$3" | tr 'A-F' 'a-f')" ] || die "$1 reads back as $2, not $3. Do not use $ENGINE"; }
is owner "$(get 'owner()(address)')" "$OWNER"; is treasury "$(get 'treasury()(address)')" "$TREASURY"; is feeBps "$(get 'feeBps()(uint16)')" "$FEE"; is paused "$(get 'paused()(bool)')" false
is factory "$(get 'factory()(address)')" "$FACTORY"; is usdg "$(get 'usdg()(address)')" "$USDG"; is weth "$(get 'weth()(address)')" "$WETH"
is runtime "$(cast code "$ENGINE" --rpc-url "$RPC" </dev/null)" "$RUNTIME"
python3 - "$OUT" "$ENGINE" "$BLOCK" "$TX" "$FROM" "$OWNER" "$TREASURY" "$FEE" "$USED" <<'P'
import datetime, json, sys
k = ['engine', 'block', 'tx', 'deployer', 'owner', 'treasury', 'feeBps', 'gasUsed']; d = dict(zip(k, sys.argv[2:]))
for n in ('block', 'feeBps', 'gasUsed'): d[n] = int(d[n])
json.dump({'chainId': 4663, 'contract': 'Arbicash', **d, 'recordedAt': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}, open(sys.argv[1], 'w'), indent=2); open(sys.argv[1], 'a').write('\n')
P
say ""; say "engine   $ENGINE (block $BLOCK, $USED gas)"; say "checked  owner, treasury, fee, factory, tokens, and the code on chain is byte for byte this build"; say "written  $OUT"

if [ -n "${REHEARSE:-}" ]; then
  say "running real cycles on the copy"; FORK_URL="$RPC" forge test --match-contract ArbicashForkTest -vv </dev/null 2>&1 | grep -E '^\[|^  |^Suite|Ran|Error|FAIL' || die "the fork test failed"
  say "REHEARSAL FINISHED. Nothing reached Robinhood Chain."
elif [ -z "${SKIP_VERIFY:-}" ]; then
  V="forge verify-contract $ENGINE src/Arbicash.sol:Arbicash --chain 4663 --verifier sourcify"
  if $V >"$WORK/verify.log" 2>&1; then say "source   published on Sourcify"; else say "source   NOT published yet. Try again with: $V"; fi
fi
say "The site keeps using the engine it has until it is pointed at this one: see README.md."

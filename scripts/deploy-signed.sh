#!/usr/bin/env bash
# Deploy when the network's RPC is flaky: build the package txs, sign them offline, then send them until they land.
#   scripts/deploy-signed.sh prepare onyx|mainnet <package-dir> ...   build unsigned txs (reads the account once; no key needed)
#   scripts/deploy-signed.sh sign    onyx|mainnet                     sign them here, offline: asks the key's password once per tx
#   scripts/deploy-signed.sh send    onyx|mainnet                     broadcast them in order, retrying until each one lands
# Only `sign` touches the key. The txs live in .deploy/<net>/ (git-ignored).
set -euo pipefail
export GNOROOT="$HOME/.local/gno/src" PATH="$HOME/.local/gno/bin:$PATH"

STEP="${1:-}"; NET="${2:-onyx}"
case "$NET" in
  onyx)    CHAIN=onyx-1;    RPC=https://rpc.onyx.testnets.gno.land:443 ;;
  mainnet) CHAIN=gnoland-1; RPC=https://rpc.gno.land:443 ;;
  local)   CHAIN=dev;       RPC=http://127.0.0.1:26657 ;;
  *) echo "usage: $0 prepare|sign|send onyx|mainnet [package-dir ...]"; exit 1 ;;
esac
KEY="${VAEL_KEY:-vael}"
HOME_FLAG=(); [ -n "${GNOKEY_HOME:-}" ] && HOME_FLAG=(-home "$GNOKEY_HOME")
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/.deploy/$NET"

# The key's address, from the local keybase (no password needed).
addr() { gnokey list ${HOME_FLAG[@]+"${HOME_FLAG[@]}"} | sed -n "s/^[0-9]*\. $KEY (.*addr: \(g1[a-z0-9]*\).*/\1/p" | head -1; }

# Ask the RPC, up to 30 times, 20 s each.
ask() {
  local i out
  for i in $(seq 1 30); do
    out="$(/usr/bin/timeout 20 gnokey query "$@" -remote "$RPC" 2>&1 || true)"
    case "$out" in *'"account_number"'*|*'"status":"'*) printf '%s' "$out"; return 0 ;; esac
    sleep 3
  done
  echo "the $NET RPC didn't answer after 30 tries" >&2; return 1
}

case "$STEP" in
prepare)
  shift 2; [ $# -gt 0 ] || { echo "name the package dirs, e.g. p/vael/halls r/vael r/hippodrome"; exit 1; }
  A="$(addr)"; [ -n "$A" ] || { echo "no key named $KEY"; exit 1; }
  acct="$(ask auth/accounts/"$A")"
  num="$(printf '%s' "$acct" | sed -n 's/.*"account_number": *"\([0-9]*\)".*/\1/p')"
  seq="$(printf '%s' "$acct" | sed -n 's/.*"sequence": *"\([0-9]*\)".*/\1/p')"
  rm -rf "$DIR"; mkdir -p "$DIR"
  printf 'NUM=%s\nSEQ=%s\n' "$num" "$seq" > "$DIR/account"
  i=0
  for d in "$@"; do
    case "$d" in p/*) path="gno.land/p/$A/${d#p/}" ;; r/*) path="gno.land/r/$A/${d#r/}" ;; *) echo "bad dir $d"; exit 1 ;; esac
    [ "$d" = r/vael ] && path="gno.land/r/$A/vael"
    f="$DIR/$(printf %02d $i)-$(echo "$d" | tr / _).json"
    gnokey maketx addpkg ${HOME_FLAG[@]+"${HOME_FLAG[@]}"} -pkgdir "$ROOT/gno/$d" -pkgpath "$path" \
      -gas-wanted 600000000 -gas-fee 600000ugnot -max-deposit 30000000ugnot -broadcast=false "$KEY" > "$f"
    echo "prepared $path  (sequence $((seq + i)))"
    i=$((i + 1))
  done
  echo "account $num, starting at sequence $seq. Next: scripts/deploy-signed.sh sign $NET"
  ;;
sign)
  # shellcheck disable=SC1091
  . "$DIR/account"; i=0
  for f in "$DIR"/[0-9][0-9]-*.json; do
    case "$f" in *.signed.json) continue ;; esac
    echo "signing $(basename "$f") (sequence $((SEQ + i)))"
    cp "$f" "${f%.json}.signed.json"
    gnokey sign ${HOME_FLAG[@]+"${HOME_FLAG[@]}"} -tx-path "${f%.json}.signed.json" -chainid "$CHAIN" \
      -account-number "$NUM" -account-sequence $((SEQ + i)) "$KEY"
    i=$((i + 1))
  done
  echo "signed $i. Next: scripts/deploy-signed.sh send $NET"
  ;;
send)
  # shellcheck disable=SC1091
  . "$DIR/account"; A="$(addr)"; i=0
  # The account's sequence on chain right now, or nothing if the RPC didn't answer.
  seqnow() { /usr/bin/timeout 20 gnokey query auth/accounts/"$A" -remote "$RPC" 2>/dev/null | sed -n 's/.*"sequence": *"\([0-9]*\)".*/\1/p' || true; }
  for f in "$DIR"/*.signed.json; do
    want=$((SEQ + i)); i=$((i + 1))
    [ -e "$f.sent" ] && { echo "✓ $(basename "$f") already sent"; continue; }
    echo "→ sending $(basename "$f") (sequence $want)"
    n=0
    while :; do
      n=$((n + 1)); [ $n -gt 300 ] && { echo "gave up after $n tries"; exit 1; }
      code=0; out="$(/usr/bin/timeout 60 gnokey broadcast ${HOME_FLAG[@]+"${HOME_FLAG[@]}"} -remote "$RPC" "$f" 2>&1)" || code=$?
      if printf '%s' "$out" | grep -q 'OK!'; then printf '%s\n' "$out" | tee "$f.sent"; break; fi
      # It may have landed even though the answer was lost: the account's sequence then moved past it.
      now="$(seqnow)"
      if [ -n "$now" ] && [ "$now" -gt "$want" ]; then echo "landed (the account is at sequence $now)" | tee "$f.sent"; break; fi
      if [ $code -eq 124 ] || [ -z "$out" ] || printf '%s' "$out" | grep -qiE 'deadline exceeded|unable to send request|unable to call|502|503|504|EOF|connection (refused|reset)|timeout|bad gateway'; then
        echo "  try $n: no answer from the RPC, trying again"; sleep 5; continue
      fi
      echo "✗ the chain refused it:"; printf '%s\n' "$out"; exit 1
    done
  done
  echo "all sent"
  ;;
*) echo "usage: $0 prepare|sign|send onyx|mainnet [package-dir ...]"; exit 1 ;;
esac

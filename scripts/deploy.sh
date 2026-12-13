#!/usr/bin/env bash
# Deploy Vael's packages in order. Usage: scripts/deploy.sh onyx|mainnet [package-dir ...]
# With no package dirs it sends every package not yet on the network; name dirs (e.g. p/vael/halls r/vael) to re-send
# those. On a network whose new code waits for review ("inert"), re-sending a package that is still waiting replaces its
# parked code; once a reviewer has looked at it, re-sending voids that review, so don't.
# gnokey asks for the key's password once per package; nothing else is stored.
set -euo pipefail
export GNOROOT="$HOME/.local/gno/src" PATH="$HOME/.local/gno/bin:$PATH"

NET="${1:-onyx}"
case "$NET" in
  onyx)    CHAIN=onyx-1;    RPC=https://rpc.onyx.testnets.gno.land:443; WEB=https://onyx.testnets.gno.land ;;
  mainnet) CHAIN=gnoland-1; RPC=https://rpc.gno.land:443;              WEB=https://gno.land ;;
  *) echo "usage: $0 onyx|mainnet"; exit 1 ;;
esac

KEY=vael
NS=g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z
ROOT="$(cd "$(dirname "$0")/../gno" && pwd)"

# dir -> path, in dependency order
PKGS=(
  "p/vael/rng       gno.land/p/$NS/vael/rng"
  "p/vael/chariot   gno.land/p/$NS/vael/chariot"
  "p/vael/halls     gno.land/p/$NS/vael/halls"
  "r/vael           gno.land/r/$NS/vael"
  "r/hippodrome     gno.land/r/$NS/hippodrome"
)
ONLY=("${@:2}")

# On the network at all, live or waiting for review.
# Onyx's RPC sometimes times out: try a few times, and print nothing (never fail) if it can't tell.
status() {
  local out i
  for i in 1 2 3 4; do
    out="$(/usr/bin/timeout 20 gnokey query vm/qpkgmeta_json -data "$1" -remote "$RPC" 2>/dev/null || true)"
    case "$out" in *'"status":"'*) printf '%s' "$out" | sed -n 's/.*"status":"\([a-z]*\)".*/\1/p'; return 0 ;; esac
    sleep 2
  done
  return 0
}
wanted() { [ ${#ONLY[@]} -eq 0 ] && return 1; for d in "${ONLY[@]}"; do [ "$d" = "$1" ] && return 0; done; return 1; }

for line in "${PKGS[@]}"; do
  read -r dir path <<<"$line"
  if [ ${#ONLY[@]} -gt 0 ] && ! wanted "$dir"; then echo "· $path left as it is"; continue; fi
  st="$(status "$path")"
  [ -z "$st" ] && echo "  ($path: Onyx didn't answer the status check; sending anyway)"
  if [ ${#ONLY[@]} -eq 0 ] && [ -n "$st" ] && [ "$st" != "absent" ]; then echo "✓ $path is already on $NET ($st)"; continue; fi
  if [ "$st" = "live" ]; then echo "✗ $path is live on $NET and can't be replaced"; exit 1; fi
  echo "→ deploying $path to $NET ($CHAIN)"
  gnokey maketx addpkg \
    -pkgdir "$ROOT/$dir" -pkgpath "$path" \
    -gas-wanted 600000000 -gas-fee 600000ugnot -max-deposit 30000000ugnot \
    -broadcast -chainid "$CHAIN" -remote "$RPC" "$KEY"
  echo "✓ $path"
done

echo
echo "Kingdom: $WEB/r/$NS/vael"
echo "Hippodrome: $WEB/r/$NS/hippodrome"
echo "Status: gnokey query vm/qpkgmeta_json -data gno.land/r/$NS/vael -remote $RPC"

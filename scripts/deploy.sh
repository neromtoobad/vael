#!/usr/bin/env bash
# Deploy Vael's packages in order. Usage: scripts/deploy.sh onyx|mainnet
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
)

exists() { curl -s -o /dev/null -w "%{http_code}" "$WEB/${1#gno.land}" | grep -q 200; }

for line in "${PKGS[@]}"; do
  read -r dir path <<<"$line"
  if exists "$path"; then echo "✓ $path is already on $NET"; continue; fi
  echo "→ deploying $path to $NET ($CHAIN)"
  gnokey maketx addpkg \
    -pkgdir "$ROOT/$dir" -pkgpath "$path" \
    -gas-wanted 600000000 -gas-fee 600000ugnot -max-deposit 30000000ugnot \
    -broadcast -chainid "$CHAIN" -remote "$RPC" "$KEY"
  echo "✓ $path"
done

echo
echo "Kingdom: $WEB/r/$NS/vael"

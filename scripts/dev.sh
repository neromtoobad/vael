#!/bin/sh
# A local gno.land node with every Vael package loaded, and gnoweb on :8888.
# The deploy key is the same address the packages are named under on the real chains.
# test1 (the well-known dev key) gets GNOT for the local drip.
export GNOROOT="$HOME/.local/gno/src" PATH="$HOME/.local/gno/bin:$PATH"
cd "$(dirname "$0")/../gno" || exit 1
exec gnodev local \
  -deploy-key g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z \
  -add-account g1luxa504d5zy5h4k8kclherhpf98umtjnm46y5z=10000000000000ugnot \
  -add-account g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5=10000000000000ugnot \
  -empty-blocks -empty-blocks-interval 2 \
  -node-rpc-listener 127.0.0.1:26657 -web-listener 127.0.0.1:8888 \
  "$@"

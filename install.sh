#!/bin/sh
# Installs ternTS without Node: the binary from the latest GitHub release, checked against its
# SHA256SUMS, in ~/.ternts, with `ternts` linked into ~/.local/bin. Run it again to update.
#
#     curl -fsSL https://raw.githubusercontent.com/Ternlang-tn/ternts/main/install.sh | sh
#
# TERNTS_HOME and TERNTS_BIN change the two directories; TERNTS_FROM where it downloads from.
set -eu
FROM="${TERNTS_FROM:-https://github.com/Ternlang-tn/ternts/releases/latest/download}"
HOME_DIR="${TERNTS_HOME:-$HOME/.ternts}"
BIN_DIR="${TERNTS_BIN:-$HOME/.local/bin}"
say() { printf 'ternts-install: %s\n' "$*"; }
die() { say "$*" >&2; exit 1; }

case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux) os=linux ;;
    *) die "no build for $(uname -s) (macOS and Linux only); with Node: npm i -D @ternlang/ternts" ;;
esac
case "$(uname -m)" in
    arm64 | aarch64) cpu=arm64 ;;
    x86_64 | amd64) cpu=x64 ;;
    *) die "no build for $(uname -m) (arm64 and x86_64 only)" ;;
esac
file="ternts-$os-$cpu.tar.gz"
if command -v shasum >/dev/null 2>&1; then sum() { shasum -a 256 "$1" | cut -d' ' -f1; }
elif command -v sha256sum >/dev/null 2>&1; then sum() { sha256sum "$1" | cut -d' ' -f1; }
else die "needs shasum or sha256sum to check the download"; fi

tmp="$(mktemp -d "${TMPDIR:-/tmp}/ternts-install.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT INT TERM
curl -fsSL --retry 3 -o "$tmp/$file" "$FROM/$file" || die "download failed: $FROM/$file"
curl -fsSL --retry 3 -o "$tmp/SHA256SUMS" "$FROM/SHA256SUMS" || die "download failed: $FROM/SHA256SUMS"
want="$(grep " $file\$" "$tmp/SHA256SUMS" | cut -d' ' -f1)"
[ -n "$want" ] && [ "$(sum "$tmp/$file")" = "$want" ] || die "checksum mismatch for $file (try again)"
tar --no-same-owner -C "$tmp" -xzf "$tmp/$file"
v="$("$tmp/ternts/ternts" --version)" || die "the downloaded ternts doesn't run on this machine"

# only ever replaces a directory this script made
if [ -e "$HOME_DIR" ] && [ ! -f "$HOME_DIR/serve-js/version" ]; then die "$HOME_DIR exists and isn't a ternTS install; set TERNTS_HOME"; fi
mkdir -p "$(dirname "$HOME_DIR")" "$BIN_DIR"
rm -rf "$HOME_DIR.new"
mv "$tmp/ternts" "$HOME_DIR.new"
rm -rf "$HOME_DIR"
mv "$HOME_DIR.new" "$HOME_DIR"
ln -sf "$HOME_DIR/ternts" "$BIN_DIR/ternts"
say "installed ternTS $v; \`ternts\` is linked in $BIN_DIR"
case ":$PATH:" in
    *":$BIN_DIR:"*) ;;
    *) say "add it to your PATH: export PATH=\"$BIN_DIR:\$PATH\"" ;;
esac
say "try: ternts serve    in a React + TypeScript app"

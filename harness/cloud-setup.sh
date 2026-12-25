#!/bin/bash
# Setup script of a Claude Code cloud environment (Ubuntu): Tern from its dev branch, and what builds wasm.
set -e
command -v clang >/dev/null || { apt-get update -qq; apt-get install -y -qq clang lld; }
[ -d /opt/tern ] || git clone --depth 1 --branch dev https://github.com/Ternlang-tn/tern.git /opt/tern
/opt/tern/install.sh /usr/local/bin
if [ ! -d /opt/wasi-sdk ]; then
  arch=$(uname -m | sed 's/aarch64/arm64/')
  mkdir -p /opt/wasi-sdk
  curl -fsSL "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-34/wasi-sdk-34.0-$arch-linux.tar.gz" | tar xz -C /opt/wasi-sdk --strip-components 1
fi
tern version

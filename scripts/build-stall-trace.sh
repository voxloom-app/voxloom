#!/usr/bin/env bash
# Local macOS Whisper + cleanup probe only. No install, launch or notarization.
set -euo pipefail
cd "$(dirname "$0")/.."
# Use the same absolute target for the worker, Tauri and bundle checks.
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/src-tauri/target}"
if [[ "$CARGO_TARGET_DIR" != /* ]]; then export CARGO_TARGET_DIR="$PWD/$CARGO_TARGET_DIR"; fi
while IFS= read -r var; do unset "$var"; done < <(compgen -e | grep '^APPLE_' || true)
target="$(rustc -vV | grep '^host: ' | cut -d ' ' -f2)"
case "$target" in
  aarch64-apple-darwin|x86_64-apple-darwin) ;;
  *) printf 'Expected a macOS Rust host.\n' >&2; exit 1 ;;
esac
bash scripts/release/build-worker.sh "$target"
export VITE_STALL_TRACE=1
npm run tauri -- build --bundles app --config '{"bundle":{"externalBin":["binaries/voxloom-cleanup-worker"],"resources":{"licenses/cleanup-worker/THIRD-PARTY-NOTICES.txt":"licenses/cleanup-worker/THIRD-PARTY-NOTICES.txt"}}}' -- --locked --features whisper
app="$CARGO_TARGET_DIR/release/bundle/macos/Voxloom.app"
test -x "$app/Contents/MacOS/voxloom-cleanup-worker"
codesign --verify --deep --strict "$app"
bash scripts/macos-assert-entitlements.sh "$app"
printf 'Diagnostic app built (not installed): %s\n' "$app"

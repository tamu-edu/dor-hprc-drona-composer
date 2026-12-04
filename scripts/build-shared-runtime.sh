#!/bin/bash
# Builds drona-runtime-<version>.tar.gz: the files of runtime_support listed in
# runtime_support/SHARED_RUNTIME, for sites to unpack on shared storage (see the docs page
# "Shared Runtime Copy"). Used by .github/workflows/release.yml; also works from a checkout.
#
# Usage: scripts/build-shared-runtime.sh <version> [output-dir]
#   creates <output-dir>/drona-runtime-<version>.tar.gz (top folder drona-runtime-<version>/)
#   and its .sha256 file. output-dir defaults to the current directory.
set -euo pipefail

VERSION="${1:?usage: $0 <version> [output-dir]}"
OUT="$(mkdir -p "${2:-.}" && cd "${2:-.}" && pwd)"
REPO="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
SRC="$REPO/runtime_support"
NAME="drona-runtime-$VERSION"
ASSET="$NAME.tar.gz"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir "$STAGE/$NAME"

# Copy each listed path, keeping its place in runtime_support/.
while IFS= read -r line; do
  path="${line%%#*}"
  path="$(echo "$path" | xargs)"          # trim
  [ -z "$path" ] && continue
  if [ ! -e "$SRC/$path" ]; then
    echo "SHARED_RUNTIME lists $path, which is not in runtime_support/" >&2
    exit 1
  fi
  mkdir -p "$STAGE/$NAME/$(dirname "$path")"
  cp -R "$SRC/$path" "$STAGE/$NAME/$path"
done < "$SRC/SHARED_RUNTIME"

find "$STAGE/$NAME" -name '__pycache__' -prune -exec rm -rf {} +
cp "$SRC/SHARED_RUNTIME" "$STAGE/$NAME/"
echo "$VERSION" > "$STAGE/$NAME/VERSION"

# Owner root/0 in the archive: whoever extracts it owns the files.
tar -czf "$OUT/$ASSET" --owner=0 --group=0 --numeric-owner -C "$STAGE" "$NAME"
(cd "$OUT" && sha256sum "$ASSET" > "$ASSET.sha256")
echo "$OUT/$ASSET"

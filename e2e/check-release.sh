#!/usr/bin/env bash
# Checks that release builds leave out the slice's fast clock (G7a), the rowing states' gallery and
# capture mode (G7c), the database check (U8), and the spike, gallery and audio check: exports the iOS JavaScript as a release build and
# as a dev build, and searches both for text only that code holds. Jest always runs as a dev build,
# so this is the one check of the release side. The dev export must hold the text, so a renamed
# message can't make the release search pass without looking.
set -euo pipefail
cd "$(dirname "$0")/.."

# Each marker is a whole string literal in ASCII: the release bundle is Hermes bytecode, which keeps
# a string with any other character as UTF-16, where a plain search can't see it.
MARKERS=(
  'at least as fast as its base' # src/dev/spedUpClock.ts, the fast clock's error
  'speed must be a whole number' # src/dev/slicePace.ts, the speed parsing
  'No rowing state' # src/dev/rowingStates/RowingStatesScreen.tsx, capture mode's unknown-id error
  'Round trip failed' # src/dev/database/DatabaseCheckScreen.tsx, the database check's error
  'Silent stretch started: no audio session' # src/dev/spike/SpikeScreen.tsx, the native spike
  'Colour roles' # src/dev/gallery/GalleryScreen.tsx, the components gallery
  'Audio check (G2)' # src/dev/audioCheck/AudioCheckScreen.tsx, the audio check
)

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT

export_bundle() { npx expo export --platform ios --output-dir "$out/$1" "${@:2}" >"$out/$1.log" 2>&1 || {
  cat "$out/$1.log" >&2
  echo "The $1 export failed" >&2
  exit 1
}; }

export_bundle release
export_bundle dev --dev

failed=0
for marker in "${MARKERS[@]}"; do
  if ! grep -rqF "$marker" "$out/dev"; then
    echo "The dev export lacks \"$marker\"; update the markers in $0" >&2
    failed=1
  fi
  if grep -rqF "$marker" "$out/release"; then
    echo "The release export holds \"$marker\": test-only code ships" >&2
    failed=1
  fi
done
[[ "$failed" == 0 ]] && echo "Release export leaves out the fast clock, the speed parsing, the rowing states, the database check, the spike, the gallery and the audio check"
exit "$failed"

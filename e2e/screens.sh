#!/usr/bin/env bash
# G7c: takes the still pictures listed in e2e/screens.txt on one pinned simulator and compares them
# with e2e/baselines/ (npm run e2e:screens). With --update it saves this run's pictures as the new
# baselines instead. Each line of screens.txt is taken in portrait and landscape at each text size it
# names. Both modes first check that every listed picture was taken, and nothing else. Differences
# and this run's pictures land in e2e/output/screens/.
set -uo pipefail
cd "$(dirname "$0")/.."

APP_ID=com.dsh971.nor4x4 # app.config.ts ios.bundleIdentifier
# The baselines are only comparable on this exact device, so the run refuses any other.
DEVICE_NAME="Nor4x4 screens"
DEVICE_TYPE=com.apple.CoreSimulator.SimDeviceType.iPhone-16e # the smallest phone installed
RUNTIME=com.apple.CoreSimulator.SimRuntime.iOS-27-2
LARGEST_TEXT=accessibility-extra-extra-extra-large
DEFAULT_TEXT=large

is_update=false
case "${1:-}" in
  "") ;;
  --update) is_update=true ;;
  *) echo "usage: e2e/screens.sh [--update]" >&2; exit 2 ;;
esac

# A JAVA_HOME already set wins, for a JDK installed some other way.
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21}"
[[ -x "$JAVA_HOME/bin/java" ]] || { echo "Maestro needs Java at $JAVA_HOME (brew install openjdk@21)" >&2; exit 1; }
curl -sf localhost:8081/status >/dev/null || { echo "Metro isn't running: npx expo start --dev-client" >&2; exit 1; }

device_json=$(xcrun simctl list devices --json) || exit 1
udid=$(DEVICE_NAME="$DEVICE_NAME" python3 -I -c '
import json, os, sys
devices = json.load(sys.stdin)["devices"]
name = os.environ["DEVICE_NAME"]
found = [(runtime, d) for runtime, ds in devices.items() for d in ds if d["name"] == name]
if len(found) > 1:
    sys.exit(f"{len(found)} simulators are named {name}; delete all but one")
if found:
    runtime, d = found[0]
    print(d["udid"], runtime, d["deviceTypeIdentifier"])
' <<<"$device_json") || exit 1
if [[ -z "$udid" ]]; then
  echo "Creating the $DEVICE_NAME simulator (iPhone 16e, iOS 27.2)"
  udid=$(xcrun simctl create "$DEVICE_NAME" "$DEVICE_TYPE" "$RUNTIME") || {
    echo "Couldn't create it: install the iOS 27.2 simulator runtime in Xcode" >&2
    exit 1
  }
else
  read -r udid runtime device_type <<<"$udid"
  [[ "$runtime" == "$RUNTIME" && "$device_type" == "$DEVICE_TYPE" ]] || {
    echo "$DEVICE_NAME is $device_type on $runtime, not iPhone 16e on iOS 27.2;" \
      "the baselines don't compare across devices. Delete it and rerun to recreate it." >&2
    exit 1
  }
fi
xcrun simctl boot "$udid" 2>/dev/null
xcrun simctl bootstatus "$udid" -b >/dev/null || { echo "$DEVICE_NAME didn't boot" >&2; exit 1; }
xcrun simctl get_app_container "$udid" "$APP_ID" >/dev/null 2>&1 || {
  echo "The dev build isn't on $DEVICE_NAME: npx expo run:ios --device \"$DEVICE_NAME\"" >&2
  exit 1
}

staged=e2e/baselines.next
retired=e2e/baselines.old
# An --update stopped mid-swap leaves the old baselines here; deleting them would lose the only copy.
[[ ! -e "$retired" ]] || {
  echo "$retired holds baselines from an interrupted --update. Move it back to e2e/baselines" \
    "(or delete it if e2e/baselines is complete), then rerun." >&2
  exit 1
}
work=$(mktemp -d)
reset_device() {
  xcrun simctl ui "$udid" content_size "$DEFAULT_TEXT" || echo "Couldn't reset the text size" >&2
  xcrun simctl status_bar "$udid" clear || echo "Couldn't clear the status bar" >&2
  xcrun simctl terminate "$udid" "$APP_ID" >/dev/null 2>&1
  rm -rf "$work" "$staged"
}
trap reset_device EXIT
trap 'exit 130' INT TERM

# One Maestro flow per text size and orientation, and the list of every picture they must take, both
# from screens.txt, so the list can't drift from what's taken.
PASSES=(default:LANDSCAPE_LEFT:landscape largest:LANDSCAPE_LEFT:landscape
  default:PORTRAIT:portrait largest:PORTRAIT:portrait) # landscape first, so the run ends upright
expected="$work/expected.txt"
: >"$expected"
cp e2e/capture-state.yaml "$work/" || exit 1
for pass in "${PASSES[@]}"; do
  IFS=: read -r text_size orientation orientation_name <<<"$pass"
  flow="$work/$text_size-$orientation_name.yaml"
  printf 'appId: %s\n---\n- setOrientation: %s\n' "$APP_ID" "$orientation" >"$flow"
  while read -r state sizes shows; do
    [[ -z "$state" || "$state" == \#* ]] && continue
    if ! [[ "$state" =~ ^[a-z0-9-]+$ && "$sizes" =~ ^(default|largest)(,(default|largest))?$ \
      && -n "$shows" && "$shows" != *[\"\\]* ]]; then
      echo "e2e/screens.txt: can't read the line for \"$state\"" >&2
      exit 1
    fi
    [[ ",$sizes," == *",$text_size,"* ]] || continue
    printf -- '- runFlow:\n    file: capture-state.yaml\n    env:\n      STATE: %s\n      SHOWS: "%s"\n' \
      "$state" "$shows" >>"$flow"
    echo "$text_size-$orientation_name-$state.png" >>"$expected"
  done <e2e/screens.txt
done
[[ -s "$expected" ]] || { echo "e2e/screens.txt lists no pictures" >&2; exit 1; }

xcrun simctl status_bar "$udid" override --time 9:41 --batteryState charged --batteryLevel 100 \
  --cellularBars 4 --wifiBars 3 --dataNetwork wifi || exit 1

swiftc -O e2e/compare-screens.swift -o "$work/compare-screens" || exit 1

output=e2e/output/screens
rm -rf "$output"
mkdir -p "$output/shots"

for pass in "${PASSES[@]}"; do
  IFS=: read -r text_size orientation orientation_name <<<"$pass"
  if [[ "$text_size" == largest ]]; then
    xcrun simctl ui "$udid" content_size "$LARGEST_TEXT" || exit 1
  else
    xcrun simctl ui "$udid" content_size "$DEFAULT_TEXT" || exit 1
  fi
  echo "== $text_size text, $orientation_name"
  debug="$work/debug-$text_size-$orientation_name"
  maestro --device "$udid" test --flatten-debug-output --debug-output "$debug" \
    -e PICTURE_SET="$text_size-$orientation_name" "$work/$text_size-$orientation_name.yaml" || {
    echo "The $text_size $orientation_name pictures failed to take; Maestro's log is in $output/" >&2
    cp "$debug/maestro.log" "$output/maestro-$text_size-$orientation_name.log" 2>/dev/null
    exit 1
  }
  find "$debug" -path '*/takeScreenshot/*.png' -exec cp {} "$output/shots/" \; || exit 1
done

"$work/compare-screens" check "$expected" "$output/shots" || {
  echo "This run didn't take exactly the pictures e2e/screens.txt lists" >&2
  exit 1
}

if [[ "$is_update" == true ]]; then
  # The old baselines stay in place until the new set is copied whole and checked.
  rm -rf "$staged"
  mkdir -p "$staged" && cp "$output/shots/"*.png "$staged/" \
    && "$work/compare-screens" check "$expected" "$staged" || {
    echo "Couldn't stage the new baselines; e2e/baselines/ is unchanged" >&2
    exit 1
  }
  if [[ -d e2e/baselines ]]; then
    mv e2e/baselines "$retired" || { echo "Couldn't move the old baselines aside" >&2; exit 1; }
  fi
  mv "$staged" e2e/baselines || {
    mv "$retired" e2e/baselines
    echo "Couldn't save the new baselines; the old ones are back" >&2
    exit 1
  }
  rm -rf "$retired"
  echo "Saved $(wc -l <"$expected" | tr -d ' ') baselines in e2e/baselines/"
  exit 0
fi
"$work/compare-screens" compare "$expected" e2e/baselines "$output/shots" "$output/diffs" || {
  echo "If every change is intended: npm run e2e:screens -- --update" >&2
  exit 1
}

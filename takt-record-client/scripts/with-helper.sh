#!/bin/zsh
# Records a take that uploads a file or drags something: starts a headless Chromium on a port, the helper beside it,
# and takt-record attached to both. Run it from the repo of the change, like takt-record itself.
# Usage: with-helper.sh rehearse|run <take.json> [browser-helper flags: --file <path> --drag-from <css> --drag-to <css> --drag-text <words>]
MODE=$1; TAKE=$2; shift 2
HERE=${0:A:h}; PORT=${TAKT_HELPER_PORT:-9631}
CHROME=${TAKT_RECORD_CHROME:-$(ls -d ~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-*/chrome-headless-shell 2>/dev/null | sort -t- -k2 -n | tail -1)}
[[ -x $CHROME ]] || { echo "No Chromium found: run npx playwright install chromium, or set TAKT_RECORD_CHROME"; exit 2; }
PROFILE=$(mktemp -d)
"$CHROME" --remote-debugging-port=$PORT --user-data-dir=$PROFILE --no-first-run --no-default-browser-check --hide-scrollbars --mute-audio --force-color-profile=srgb --window-size=1600,900 --force-device-scale-factor=1.2 --headless about:blank > $PROFILE/chrome.log 2>&1 &
CPID=$!
sleep 2
node $HERE/browser-helper.mjs --port $PORT "$@" > $PROFILE/helper.log 2>&1 &
HPID=$!
sleep 1
node ~/.claude/skills/takt-record/scripts/takt-record.mjs $MODE "$TAKE" --cdp $PORT --page about:blank
CODE=$?
kill $HPID $CPID 2>/dev/null
echo "--- helper"; cat $PROFILE/helper.log
rm -r $PROFILE
exit $CODE

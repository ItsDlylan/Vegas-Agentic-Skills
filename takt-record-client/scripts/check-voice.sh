#!/bin/zsh
# Transcribes every voice-<n>.wav of a clip folder beside the line it should say, so a dropped word shows.
# Usage: check-voice.sh <lines.json> <clip dir>     (WHISPER_MODEL overrides the model file)
LINES_FILE=$1; DIR=$2
MODEL=${WHISPER_MODEL:-$HOME/.agentcanvas/models/ggml-base.en.bin}
[[ -f $LINES_FILE && -d $DIR ]] || { echo "Usage: check-voice.sh <lines.json> <clip dir>"; exit 2; }
command -v whisper-cli >/dev/null || { echo "whisper-cli is not installed (brew install whisper-cpp)"; exit 2; }
[[ -f $MODEL ]] || { echo "No whisper model at $MODEL (set WHISPER_MODEL)"; exit 2; }
TMP=$(mktemp -d)
COUNT=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).length)' "$LINES_FILE")
for n in $(seq 1 $COUNT); do
  CLIP="$DIR/voice-$n.wav"
  [[ -f $CLIP ]] || { echo "$n: MISSING $CLIP"; continue; }
  # A second of silence after the clip: whisper drops a last word that ends at the file's edge.
  ffmpeg -v error -y -i "$CLIP" -af apad=pad_dur=1 -ar 16000 -ac 1 "$TMP/p$n.wav"
  echo "$n line:  $(node -e 'const l=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))[process.argv[2]-1];console.log(typeof l==="string"?l:l.text)' "$LINES_FILE" $n)"
  echo "$n heard:$(whisper-cli -m "$MODEL" -f "$TMP/p$n.wav" -nt 2>/dev/null | tr -d '\n')"
done
rm -r "$TMP"

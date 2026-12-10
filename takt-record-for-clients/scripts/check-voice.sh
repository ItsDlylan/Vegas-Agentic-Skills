#!/bin/zsh
# Transcribes every voice-<n>.wav in a folder, so a word the voice model dropped is caught before recording.
# Usage: check-voice.sh <clip folder>   (WHISPER_MODEL overrides the model path)
set -e
dir="${1:?clip folder}"
model="${WHISPER_MODEL:-$HOME/.agentcanvas/models/ggml-base.en.bin}"
[[ -f "$model" ]] || { echo "No whisper model at $model (set WHISPER_MODEL)"; exit 1; }
tmp="$(mktemp -d)"
for clip in "$dir"/voice-*.wav(n); do
  n="${${clip:t:r}#voice-}"
  # Padding keeps whisper from dropping the last word of a clip that ends right on it.
  ffmpeg -v error -y -i "$clip" -af apad=pad_dur=1 -ar 16000 -ac 1 "$tmp/$n.wav"
  echo "$n: $(whisper-cli -m "$model" -f "$tmp/$n.wav" -nt 2>/dev/null | tr -s ' \n' ' ')"
done
rm -rf "$tmp"

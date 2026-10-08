#!/usr/bin/env bash
# Web-ready, lag-free video set: AV1/VP9 WebM + H.264 MP4 (faststart), 1080p + 720p, no audio, poster.
set -euo pipefail
in="$1"; out="$2"; name="$3"
mkdir -p "$out"
if ffmpeg -hide_banner -encoders 2>/dev/null | grep -q libsvtav1; then
  webm=(-c:v libsvtav1 -crf 38 -preset 6 -pix_fmt yuv420p)
else
  webm=(-c:v libvpx-vp9 -crf 36 -b:v 0 -row-mt 1 -pix_fmt yuv420p)
fi
mp4=(-c:v libx264 -crf 26 -preset slow -profile:v high -pix_fmt yuv420p -movflags +faststart)

enc() { # scale suffix
  local vf="scale=-2:$1:flags=lanczos,fps=30"
  ffmpeg -v error -y -i "$in" -an -vf "$vf" "${webm[@]}" "$out/$name$2.webm"
  ffmpeg -v error -y -i "$in" -an -vf "$vf" "${mp4[@]}" "$out/$name$2.mp4"
}
enc 1080 ""
enc 720 "-720"

if ! ffmpeg -v error -y -i "$in" -frames:v 1 -vf "scale=-2:1080" -c:v libaom-av1 -still-picture 1 -crf 30 "$out/$name.avif" 2>/dev/null; then
  rm -f "$out/$name.avif"
  ffmpeg -v error -y -i "$in" -frames:v 1 -vf "scale=-2:1080" -quality 80 "$out/$name.webp"
fi

fail=0
for f in "$out/$name.webm" "$out/$name.mp4"; do
  [[ $(stat -f%z "$f" 2>/dev/null || stat -c%s "$f") -le 1500000 ]] || { echo "over 1.5 MB: $f"; fail=1; }
done
for f in "$out/$name-720.webm" "$out/$name-720.mp4"; do
  [[ $(stat -f%z "$f" 2>/dev/null || stat -c%s "$f") -le 600000 ]] || { echo "over 600 KB: $f"; fail=1; }
done
ls -la "$out"
exit $fail

#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
target="${1:-../Research OS.app}"
if [[ "$target" != *.app || -L "$target" ]]; then
  echo "作成先は .app フォルダを指定してください。" >&2
  exit 1
fi
if [[ -e "$target" ]]; then
  id="$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$target/Contents/Info.plist" 2>/dev/null || true)"
  if [[ "$id" != io.github.yutosekiguchi.research-os.launcher ]]; then
    echo "別のアプリがあるため作成先を変更してください。" >&2
    exit 1
  fi
fi
cache="${TMPDIR:-/tmp}"
temp="$(mktemp -d "$cache/research-menu.XXXXXXXX")"
trap 'if [[ -d "$temp" && "$temp" == "$cache"/research-menu.* ]]; then /bin/rm -rf -- "$temp"; fi' EXIT
icons="$temp/ResearchOS.iconset"
mkdir -p "$icons" "$target/Contents/MacOS" "$target/Contents/Resources"
for n in 16 32 128 256 512; do
  sips --resampleWidth "$n" public/icon-512.png --out "$icons/icon_${n}x${n}.png" >/dev/null
  sips --resampleWidth "$((2*n))" public/icon-512.png --out "$icons/icon_${n}x${n}@2x.png" >/dev/null
done
iconutil -c icns "$icons" -o "$target/Contents/Resources/ResearchOS.icns"
cp mac/Info.plist "$target/Contents/Info.plist"
swiftc -swift-version 5 -O -module-cache-path "$temp/cache" mac/Launcher.swift -o "$target/Contents/MacOS/ResearchOS"
codesign --force --sign - "$target"
codesign --verify --strict "$target"
"$target/Contents/MacOS/ResearchOS" --check

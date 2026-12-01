#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
exe="/Applications/DaVinci Resolve/DaVinci Resolve.app/Contents/Applications/.hidden/Electron.app/Contents/MacOS/Electron"
if [[ ! -x "$exe" ]]; then
  chosen=$(/usr/bin/osascript -e 'POSIX path of (choose application with prompt "选择 DaVinci Resolve Studio" as alias)')
  exe="${chosen%/}/Contents/Applications/.hidden/Electron.app/Contents/MacOS/Electron"
fi
[[ -x "$exe" ]] || { echo '未找到达芬奇窗口组件'; exit 1; }
/usr/bin/shasum -a 256 -c checksums.sha256 >/dev/null
root="$HOME/Library/Application Support/Seed Audio Studio"
scripts="$HOME/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility"
umask 077
mkdir -p "$root/ipc" "$scripts"
read -r digest _ < <(/usr/bin/shasum -a 256 checksums.sha256)
version="release-${digest:0:16}"
stage=$(mktemp -d "$root/.stage.XXXXXX")
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/app"
while IFS= read -r line; do
  rel="${line:66}"
  if [[ "$rel" == app/* ]]; then
    dest="$stage/$rel"
    mkdir -p "$(dirname "$dest")"
    cp "$rel" "$dest"
  fi
done < checksums.sha256
if [[ ! -d "$root/$version" ]]; then mv "$stage/app" "$root/$version"; fi
while IFS= read -r line; do
  rel="${line:66}"; if [[ "$rel" == app/* ]]; then
    actual=$(/usr/bin/shasum -a 256 "$root/$version/${rel#app/}"); [[ "${actual:0:64}" == "${line:0:64}" ]] || { echo '本机文件校验失败'; exit 1; }
  fi
done < checksums.sha256
printf '%s' "$exe" > "$stage/exe"
printf '%s' "$version" > "$stage/version"
cp 'Seed Audio Studio.lua' "$scripts/.Seed Audio Studio.$$.tmp"
mv "$scripts/.Seed Audio Studio.$$.tmp" "$scripts/Seed Audio Studio.lua"
mv "$stage/exe" "$root/electron.txt"
mv "$stage/version" "$root/active.txt"
echo '安装完成。达芬奇 → 工作区 → 脚本 → Seed Audio Studio'

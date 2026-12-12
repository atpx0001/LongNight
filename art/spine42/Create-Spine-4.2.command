#!/bin/sh
# Licensed Spine launcher only. Import each skeleton next to its images.
set -eu
cd "$(dirname "$0")"
base=$(pwd -P)
editor=${SPINE_BIN:-/Applications/Spine.app/Contents/MacOS/Spine}
if [ ! -x "$editor" ]; then
  editor=$(command -v Spine || true)
fi
if [ ! -x "$editor" ]; then
  echo "未找到正式版 Spine。请在美术工作机上执行，也可以在 Spine 4.2 中选择「导入数据」。" >&2
  exit 1
fi
set -- -u 4.2.43
for folder in "$base"/*; do
  [ -d "$folder" ] || continue
  name=$(basename "$folder")
  src="$folder/$name.json"
  dst="$folder/$name.spine"
  [ -f "$src" ] || continue
  if [ -e "$dst" ]; then
    echo "保留已有工程 $dst"
    continue
  fi
  echo "正在导入 $name"
  set -- "$@" -i "$src" -o "$dst" -s 1 -r
done
if [ "$#" -le 2 ]; then exit 0; fi
"$editor" "$@"
for folder in "$base"/*; do
  [ -d "$folder" ] || continue
  name=$(basename "$folder")
  [ -f "$folder/$name.json" ] || continue
  dst="$folder/$name.spine"
  if [ ! -s "$dst" ]; then
    echo "未生成工程 $dst，请检查 Spine 日志。" >&2
    exit 1
  fi
  echo "已生成 $dst"
done

#!/usr/bin/env bash
# Publish the Windows installer in release/ to GitHub Releases of origin (sijingl2019/t4code).
# Usage: bash scripts/t4-publish-release.sh [-m "notes line"]... [--tag TAG] [--dry-run]
#   -m   one release-note bullet, repeatable (default: none; the commit and SHA-256 are always added)
#   --tag  tag to create or update (default: t4code-v<version>-<yyyymmdd>, one per day and version)
# Run `pnpm dist:desktop:win:x64` first. Uploading again to an existing tag replaces its assets and notes,
# so rebuilding the same day and re-running this script is how a fixed installer is re-pushed.
# `gh` uses its own login, else GH_TOKEN, else the token git already stores for github.com
# (the same one `git push` uses). The token is never printed.
set -euo pipefail

cd "$(dirname "$0")/.."

notes=()
tag=""
dry_run=0
while [ $# -gt 0 ]; do
  case "$1" in
    -m) notes+=("$2"); shift 2 ;;
    --tag) tag="$2"; shift 2 ;;
    --dry-run) dry_run=1; shift ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

latest="release/latest.yml"
[ -f "$latest" ] || { echo "找不到 $latest，请先运行 pnpm dist:desktop:win:x64。" >&2; exit 1; }
version="$(sed -n 's/^version: *//p' "$latest" | head -1 | tr -d '\r')"
exe="release/T4-Code-${version}-x64.exe"
for f in "$exe" "$exe.blockmap" "$latest"; do
  [ -f "$f" ] || { echo "缺少 $f" >&2; exit 1; }
done

repo="$(git remote get-url origin | sed -E 's#^(git@github.com:|https://github.com/)##; s#\.git$##')"
commit="$(git rev-parse HEAD)"
tag="${tag:-t4code-v${version}-$(date +%Y%m%d)}"
title="T4 Code ${version} ($(date +%Y-%m-%d))"
sha="$(sha256sum "$exe" | cut -d' ' -f1 | tr 'a-f' 'A-F')"

if [ -n "$(git status --porcelain)" ]; then
  echo "警告：工作区有未提交的改动，安装包可能不是由提交 ${commit:0:10} 构建的。" >&2
fi
if [ -n "$(git log origin/HEAD..HEAD --oneline 2>/dev/null)" ] || ! git branch -r --contains "$commit" | grep -q .; then
  echo "提交 ${commit:0:10} 还没有推送到 origin，先 git push，否则发布说明里的提交在 GitHub 上找不到。" >&2
  exit 1
fi

notes_file="$(mktemp)"
trap 'rm -f "$notes_file"' EXIT
{
  echo "Windows x64 installer built from commit \`${commit}\`."
  if [ ${#notes[@]} -gt 0 ]; then
    echo
    for line in "${notes[@]}"; do echo "- ${line}"; done
  fi
  echo
  echo "SHA-256: \`${sha}\`"
} > "$notes_file"

echo "repo:  $repo"
echo "tag:   $tag"
echo "title: $title"
echo "files: $exe, $exe.blockmap, $latest"
echo "----"
cat "$notes_file"
[ "$dry_run" = 1 ] && exit 0

if [ -z "${GH_TOKEN:-}" ] && ! gh auth status >/dev/null 2>&1; then
  GH_TOKEN="$(printf 'protocol=https\nhost=github.com\n\n' | git credential fill 2>/dev/null | sed -n 's/^password=//p')"
  export GH_TOKEN
fi
gh auth status >/dev/null 2>&1 || { echo "没有可用的 GitHub 登录：运行 gh auth login，或设置 GH_TOKEN。" >&2; exit 1; }

if gh release view "$tag" -R "$repo" >/dev/null 2>&1; then
  gh release upload "$tag" "$exe" "$exe.blockmap" "$latest" -R "$repo" --clobber
  gh release edit "$tag" -R "$repo" --target "$commit" --title "$title" --notes-file "$notes_file"
else
  gh release create "$tag" "$exe" "$exe.blockmap" "$latest" -R "$repo" \
    --target "$commit" --title "$title" --notes-file "$notes_file" --latest
fi
echo "https://github.com/${repo}/releases/tag/${tag}"

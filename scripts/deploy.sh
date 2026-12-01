#!/usr/bin/env bash

set -euo pipefail

usage() {
  printf '사용법: %s <dev|prd>\n' "$0" >&2
  exit 2
}

[[ $# -eq 1 ]] || usage

case "$1" in
  dev)
    target_branch="deploy/dev"
    source_ref="HEAD"
    source_description="현재 작업 브랜치 HEAD"
    ;;
  prd)
    target_branch="deploy/prd"
    git fetch origin main:refs/remotes/origin/main
    source_ref="refs/remotes/origin/main"
    source_description="origin/main"
    ;;
  *)
    usage
    ;;
esac

repo_root="$(git rev-parse --show-toplevel)"
cd "$repo_root"

source_sha="$(git rev-parse "$source_ref^{commit}")"
remote_sha="$(git ls-remote --heads origin "refs/heads/$target_branch" | awk 'NR == 1 { print $1 }')"

printf '%s 배포 준비: %s (%s) → %s\n' \
  "$1" "$source_description" "${source_sha:0:7}" "$target_branch"

git push \
  --force-with-lease="refs/heads/$target_branch:$remote_sha" \
  origin \
  "$source_sha:refs/heads/$target_branch"

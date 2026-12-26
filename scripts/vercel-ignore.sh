#!/bin/sh
# Vercel은 0이면 빌드를 건너뛰고, 1이면 빌드한다.
case "${VERCEL_GIT_COMMIT_REF:-}" in
  deploy/dev|deploy/prd) ;;
  deploy/loc) [ "$1" = "server" ] || exit 0 ;;
  *) exit 0 ;;
esac

previous=${VERCEL_GIT_PREVIOUS_SHA:-}
[ -n "$previous" ] && git cat-file -e "$previous^{commit}" 2>/dev/null || exit 1

case "$1" in
  client) set -- :/apps/client :/packages/ui-core :/packages/ui-composition ;;
  server) set -- :/apps/server ;;
  *) exit 1 ;;
esac

git diff --quiet "$previous" HEAD -- "$@" :/packages/domain :/packages/project-config \
  :/scripts/vercel-ignore.sh :/pnpm-lock.yaml :/package.json :/pnpm-workspace.yaml || exit 1

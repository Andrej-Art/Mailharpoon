#!/usr/bin/env bash
# Stop hook: a session does not end while the type check fails.
# Exit 2 hands the errors back to Claude, which keeps working. Claude Code
# lets the turn end after eight blocks in a row.

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

# Without installed dependencies there is nothing to check. Do not fall
# back to `npx tsc`: with no node_modules it would download an unrelated
# package named "tsc".
[ -x node_modules/.bin/tsc ] || exit 0

if ! output=$(node_modules/.bin/tsc --noEmit 2>&1); then
  {
    echo "Type check failed (npx tsc --noEmit). Fix these errors before you finish:"
    printf '%s\n' "$output" | head -n 60
  } >&2
  exit 2
fi

exit 0

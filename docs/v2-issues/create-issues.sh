#!/usr/bin/env bash
# Creates the v2 labels, milestone and issues from the .md files in this folder.
# Requires the GitHub CLI, authenticated: `gh auth login`.
# Usage: bash docs/v2-issues/create-issues.sh [--dry-run]
set -euo pipefail

REPO="ruitan01/repo-compass"
MILESTONE="v2"
DIR="$(cd "$(dirname "$0")" && pwd)"
DRY_RUN="${1:-}"

run() { if [ "$DRY_RUN" = "--dry-run" ]; then echo "+ $*"; else "$@"; fi; }

# name|color|description
LABELS=(
  "v2|5319e7|Project v2"
  "priority:P0|b60205|Must ship by the v2 deadline"
  "priority:P1|d93f0b|Ship by the deadline if time allows"
  "priority:P2|fbca04|Deferred until after the deadline"
  "user-feedback|0e8a16|Comes directly from v1 user testing"
  "foundation|c5def5|Shared groundwork for other issues"
  "security|000000|Security-sensitive"
  "area:graph|bfdadc|Dependency graph"
  "area:layout|bfdadc|Page layout and responsiveness"
  "area:analysis|bfdadc|Import analysis"
  "area:ux|bfdadc|UX states and copy"
  "area:guidance|bfdadc|Guided exploration"
  "area:navigation|bfdadc|Search and navigation"
  "area:preview|bfdadc|Source preview"
  "area:docs|bfdadc|Documentation"
  "area:release|bfdadc|Release and testing"
)
for l in "${LABELS[@]}"; do
  IFS="|" read -r name color desc <<<"$l"
  run gh label create "$name" --repo "$REPO" --color "$color" --description "$desc" --force
done

if ! gh api "repos/$REPO/milestones?state=all" --jq '.[].title' | grep -qx "$MILESTONE"; then
  run gh api "repos/$REPO/milestones" -f title="$MILESTONE" -f description="Project v2: feedback-driven improvements" >/dev/null
fi

EXISTING="$(gh issue list --repo "$REPO" --state all --limit 500 --json title --jq '.[].title')"

for f in "$DIR"/[0-9][0-9]-*.md; do
  title="$(head -n 1 "$f" | sed 's/^# //')"
  if grep -qxF "$title" <<<"$EXISTING"; then
    echo "skip (exists): $title"
    continue
  fi
  labels="$(grep -m1 '^Labels:' "$f" | sed 's/^Labels: //; s/, /,/g')"
  body="$(mktemp)"
  tail -n +3 "$f" > "$body"   # drop the title line and the blank line after it
  run gh issue create --repo "$REPO" --title "$title" --label "$labels" --milestone "$MILESTONE" --body-file "$body"
  rm -f "$body"
done

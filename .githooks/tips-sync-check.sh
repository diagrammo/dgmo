#!/usr/bin/env bash
# tips-sync-check.sh — refuse a dgmo push whose docs/language-reference.md TIPS
# blocks have drifted from dgmo-content's registry.guidance (diagrammo/diagrammo#2541).
#
# Usage, from .githooks/pre-push, with the gate worktree as the working directory:
#   bash .githooks/tips-sync-check.sh [<gate dir>]
#
# registry.guidance in dgmo-content is CANONICAL; dgmo-content's
# scripts/project-guidance-to-reference.mjs projects it into the TIPS blocks of
# THIS repo's docs/language-reference.md. Only dgmo-content's own gate ran the
# check, so a dgmo commit that hand-edited a block went in clean and the next
# dgmo-content push was refused for a defect it did not make — twice: #1628
# (2026-10-30, dgmo 17634dde) and #2485 (2026-11-29, dgmo 55450c27). The check
# belongs where the drift enters, which is here.
#
# 🔴 It checks the PUSHED tree. The projection script resolves
# `../dgmo/docs/language-reference.md` from its own location, which is the shared
# checkout and not the gate worktree, so it is run from a scratch workspace in
# which `dgmo` is the gate worktree and `dgmo-content` holds copies of the
# script and registry.json.
#
# 🔴 The script and registry come from dgmo-content's `origin/main`, never its
# working tree: ten sessions share that checkout and a half-edited registry.json
# there would refuse a push that has nothing to do with it (#445, #534).
#
# 🔴 It never blocks on what it cannot read. No dgmo-content checkout, no
# `origin/main` there, or no node: it says so and exits 0 — the same stance as
# the script's own skip when `dgmo/` is absent.
#
# Env: TIPS_SYNC_CONTENT_DIR overrides the dgmo-content checkout (tests).
#
# Exit 0: in sync, or could not be checked (said so).
# Exit 1: drift. The fix is printed.

set -u

gate=$(cd "${1:-$PWD}" && pwd)
content=${TIPS_SYNC_CONTENT_DIR:-$(dirname "$gate")/dgmo-content}
SCRIPT=scripts/project-guidance-to-reference.mjs

skip() { echo "pre-push: tips-sync — $1; not checked"; exit 0; }

[ -f "$gate/docs/language-reference.md" ] || skip "no docs/language-reference.md in the pushed tree"
[ -e "$content/.git" ] || skip "no dgmo-content checkout at $content"
command -v node >/dev/null 2>&1 || skip "node is not on PATH"

scratch=$(mktemp -d "${TMPDIR:-/tmp}/dgmo-tips-sync.XXXXXX")
trap 'rm -rf "$scratch"' EXIT
mkdir -p "$scratch/dgmo-content/scripts"

git -C "$content" show "origin/main:$SCRIPT" > "$scratch/dgmo-content/$SCRIPT" 2>/dev/null \
  || skip "dgmo-content has no origin/main:$SCRIPT"
git -C "$content" show "origin/main:registry.json" > "$scratch/dgmo-content/registry.json" 2>/dev/null \
  || skip "dgmo-content has no origin/main:registry.json"
ln -s "$gate" "$scratch/dgmo"

if out=$(node "$scratch/dgmo-content/$SCRIPT" --check 2>&1); then
  printf '%s\n' "$out"
  exit 0
fi

printf '%s\n' "$out"
cat <<'EOF'
pre-push: tips-sync FAILED — docs/language-reference.md TIPS blocks differ from dgmo-content's registry.guidance.
  Fix: in the dgmo-content checkout run  node scripts/project-guidance-to-reference.mjs
  (it rewrites the SHARED checkout's ../dgmo/docs/language-reference.md; from a worktree, copy
  that file in), commit the change here, push again.
  A TIPS block is a projection: edit registry.guidance in dgmo-content, never the block by hand.
EOF
exit 1

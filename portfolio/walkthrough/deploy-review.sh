#!/bin/sh
# Publishes the built review screen to GitHub Pages: https://jamesming.github.io/wrenfield-review/
# Run from anywhere: sh portfolio/walkthrough/deploy-review.sh   (build it first: npm run build:review)
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
PAGE="$HERE/../wrenfield-health/review/index.html"
[ -f "$PAGE" ] || { echo "Build first: npm run build:review (in portfolio/walkthrough)"; exit 1; }
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
gh repo clone jamesming/wrenfield-review "$WORK/site" -- --quiet
cp "$PAGE" "$WORK/site/index.html"
cd "$WORK/site"
git add index.html
if git diff --cached --quiet; then echo "Nothing changed. Already live."; exit 0; fi
git commit -q -m "Update the review screen" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
git push -q
echo "Pushed. Pages rebuilds in about a minute: https://jamesming.github.io/wrenfield-review/"

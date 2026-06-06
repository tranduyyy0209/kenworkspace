#!/usr/bin/env bash
# Deploy to Netlify when remote build credits are exhausted.
# Requires: netlify CLI logged in, .env / .env.local for production vars.
#
# IMPORTANT: Do NOT run `netlify build` then `netlify deploy --no-build` for Next.js.
# The Next.js runtime rewrites /_next/static redirects only when using a single deploy
# command. Split build+deploy causes CSS/JS 404 on production.
# See: https://github.com/netlify/next-runtime/issues/2501

set -euo pipefail
cd "$(dirname "$0")/.."

echo "→ netlify deploy --prod --build…"
netlify deploy --prod --build

echo "✓ Deploy complete"

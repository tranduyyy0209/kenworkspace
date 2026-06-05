#!/usr/bin/env bash
# Deploy to Netlify when remote build credits are exhausted.
# Requires: netlify CLI logged in, .env / .env.local for production vars.
#
# Do NOT run `netlify deploy --prod --no-build` after only `npm run build`.
# The Next.js plugin must run via `netlify build` so HTML and /_next/static/*
# asset hashes stay in sync (otherwise CSS/JS 404 on production).

set -euo pipefail
cd "$(dirname "$0")/.."

echo "→ netlify build (next build + @netlify/plugin-nextjs)…"
netlify build

echo "→ netlify deploy --prod --no-build…"
netlify deploy --prod --no-build

echo "✓ Deploy complete"

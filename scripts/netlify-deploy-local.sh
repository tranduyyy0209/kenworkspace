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

# Netlify occasionally returns 422 "no records matched" while uploading static
# chunks (race in CDN diff / digest deploy). Retry with a clean functions cache.
MAX_ATTEMPTS=3
for attempt in $(seq 1 "$MAX_ATTEMPTS"); do
  extra_args=()
  if [[ "$attempt" -gt 1 ]]; then
    extra_args+=(--skip-functions-cache)
    echo "→ retry $attempt/$MAX_ATTEMPTS (skip functions cache)…"
    sleep 3
  else
    echo "→ netlify deploy --prod --build…"
  fi

  if [[ ${#extra_args[@]} -gt 0 ]]; then
    deploy_ok=0
    netlify deploy --prod --build "${extra_args[@]}" && deploy_ok=1
  else
    deploy_ok=0
    netlify deploy --prod --build && deploy_ok=1
  fi
  if [[ "$deploy_ok" -eq 1 ]]; then
    echo "✓ Deploy complete"
    exit 0
  fi

  code=$?
  if [[ "$attempt" -eq "$MAX_ATTEMPTS" ]]; then
    echo "✗ Deploy failed after $MAX_ATTEMPTS attempts (exit $code)." >&2
    echo "  Build succeeded — this is usually a transient Netlify upload error." >&2
    echo "  Wait a minute and run: npm run deploy:netlify" >&2
    exit "$code"
  fi
  echo "⚠ Deploy upload failed (attempt $attempt) — retrying…" >&2
done

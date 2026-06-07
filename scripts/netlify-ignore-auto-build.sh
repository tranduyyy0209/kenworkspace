#!/usr/bin/env bash
# Skip Netlify builds triggered by git push. Deploy manually: npm run deploy:netlify
# Manual `netlify deploy --prod --build` is NOT affected (ignore runs only on Git events).
echo "Skipping Netlify auto-build on push. Deploy manually: npm run deploy:netlify"
exit 0

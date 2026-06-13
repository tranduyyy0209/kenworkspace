/**
 * Save Dol user-test JSON from Chrome DevTools (helper for import-listening-from-dol.ts).
 *
 * Easiest path if --auto fails:
 * 1. Open your Dol test result in Chrome
 * 2. DevTools → Network → click user-test?trackingTest=false
 * 3. Response tab → right-click → Copy value
 * 4. Paste into a file, e.g. dol-cam20-t1.json
 * 5. npx tsx scripts/import-listening-from-dol.ts cambridge-20 test-1 --from-json=dol-cam20-t1.json
 */
console.log(`See script header comments in ${__filename}`);

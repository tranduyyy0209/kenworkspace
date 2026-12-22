/** Prints every Listening part key with fallback audio URLs, for transcribe.py. */
import { listeningSets, getListeningAudioUrls } from "../../lib/listening-data";

for (const set of listeningSets) {
  if (!/^cambridge-\d+$/.test(set.id)) continue;
  for (const test of set.tests) {
    for (let part = 1; part <= 4; part++) {
      const urls = getListeningAudioUrls(set, test, part).filter((u) => u.startsWith("http") && !u.includes(".r2.dev"));
      console.log([`${set.id}:${test.id}|${part}`, ...urls].join(" "));
    }
  }
}

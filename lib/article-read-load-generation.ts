/** Ignore stale article-fetch results after url/masterId changes. */
export function createArticleReadLoadGeneration() {
  let generation = 0;
  return {
    start: () => ++generation,
    isStale: (g: number) => g !== generation,
  };
}

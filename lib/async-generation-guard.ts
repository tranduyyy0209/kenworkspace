/** Ignore stale async results after a newer request started. */
export function createAsyncGenerationGuard() {
    let generation = 0;
    return {
        start: () => ++generation,
        isStale: (g: number) => g !== generation,
    };
}

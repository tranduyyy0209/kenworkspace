/** Browser cache for the Football (bongda.com.vn) reader. */
import { createStoryClient } from "@/lib/translated-story-client";

export type { CachedStory } from "@/lib/translated-story-client";

export const bongdaClient = createStoryClient("bongda", "/api/bongda/read");
export const readCachedList = bongdaClient.readCachedList;
export const writeCachedList = bongdaClient.writeCachedList;
export const readCachedStory = bongdaClient.readCachedStory;
export const loadStory = bongdaClient.loadStory;

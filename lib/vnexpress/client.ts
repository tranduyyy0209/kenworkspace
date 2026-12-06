/** Browser cache for the VnExpress (vnexpress.net, in English) reader. */
import { createStoryClient } from "@/lib/translated-story-client";

export const vnexpressClient = createStoryClient("vnexpress_vi", "/api/vnexpress/read");

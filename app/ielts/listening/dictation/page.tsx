import { listeningTranscriptTimelines } from "@/lib/listening-transcript-timelines-generated/timelines";
import { DictationPageClient } from "@/components/listening/DictationPageClient";

/** Server: works out which parts have sentence timings; the page itself is client-side. */
export default function DictationPage() {
    return <DictationPageClient available={Object.keys(listeningTranscriptTimelines)} />;
}

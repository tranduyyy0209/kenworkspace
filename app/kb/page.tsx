"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

const KbPageClient = dynamic(
  () => import("@/components/kb/KbPageClient").then((m) => m.KbPageClient),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[50vh] items-center justify-center text-zinc-400">
        <Loader2 className="h-8 w-8 animate-spin" aria-hidden />
      </div>
    ),
  },
);

export default function KbPage() {
  return <KbPageClient />;
}

"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

const NotesPageClient = dynamic(
  () => import("@/components/notes/NotesPageClient").then((m) => m.NotesPageClient),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[50vh] items-center justify-center text-zinc-400">
        <Loader2 className="h-8 w-8 animate-spin" aria-hidden />
      </div>
    ),
  },
);

export default function NotesPage() {
  return <NotesPageClient />;
}

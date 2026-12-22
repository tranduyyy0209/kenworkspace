import type { Metadata } from "next";
import { WeeklyReportView } from "@/components/ielts/WeeklyReportView";

export const metadata: Metadata = { title: "IELTS — this week" };

export default function WeeklyReportPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-10">
      <WeeklyReportView />
    </main>
  );
}

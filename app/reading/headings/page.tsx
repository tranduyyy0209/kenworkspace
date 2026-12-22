import type { Metadata } from "next";
import { HeadingsTrainer } from "@/components/ielts/HeadingsTrainer";

export const metadata: Metadata = { title: "Matching headings trainer" };

export default function HeadingsTrainerPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:py-10">
      <HeadingsTrainer />
    </main>
  );
}

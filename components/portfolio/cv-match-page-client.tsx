"use client";

import { ScrollReveal } from "@/components/portfolio/scroll-reveal";
import { CvJdMatchSection } from "@/components/portfolio/cv-jd-match-section";

const SECTION =
  "rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 md:p-10";

export function CvMatchPageClient() {
  return (
    <div className="mx-auto max-w-3xl">
      <ScrollReveal as="section" className={SECTION}>
        <CvJdMatchSection />
      </ScrollReveal>
    </div>
  );
}

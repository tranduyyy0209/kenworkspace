import type { Metadata } from "next";
import { CvMatchPageClient } from "@/components/portfolio/cv-match-page-client";

export const metadata: Metadata = {
  title: "CV Match | Portfolio",
  description: "Paste your CV and a job description to get a match score and improvement suggestions.",
};

export default function CvMatchPage() {
  return <CvMatchPageClient />;
}

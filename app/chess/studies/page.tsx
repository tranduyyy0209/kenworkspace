"use client";

import dynamic from "next/dynamic";
import { LichessStudiesBrowsePage } from "../lichess-studies-browse";

const Browse = dynamic(
  () => Promise.resolve({ default: LichessStudiesBrowsePage }),
  { ssr: false },
);

export default function ChessStudiesPage() {
  return <Browse />;
}

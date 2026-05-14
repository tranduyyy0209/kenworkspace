import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Article · Daily News",
};

export default function NewsReadLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}

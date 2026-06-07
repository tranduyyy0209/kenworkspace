import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Read + Listen | Ken Workspace",
  description:
    "Clean reader view with AI article audio from any web page URL.",
};

export default function ReadAnyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}

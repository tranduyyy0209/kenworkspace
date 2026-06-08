import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Read + Listen",
  robots: { index: false, follow: false },
};

export default function ReadPopupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-[100dvh] bg-white dark:bg-zinc-950">{children}</div>
  );
}

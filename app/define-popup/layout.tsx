import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Add new word",
  robots: { index: false, follow: false },
};

export default function DefinePopupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="h-full bg-zinc-50 dark:bg-zinc-950">{children}</div>
  );
}

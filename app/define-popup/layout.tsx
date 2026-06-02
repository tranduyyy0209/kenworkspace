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
    <div className="min-h-screen bg-white dark:bg-zinc-900">{children}</div>
  );
}

import type { ReactNode } from "react";
import { DolphinProvider } from "@/components/dolphin/dolphin-provider";

export default function PreplyChatsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <DolphinProvider>{children}</DolphinProvider>;
}

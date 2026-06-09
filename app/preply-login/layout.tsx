import type { ReactNode } from "react";
import { DolphinProvider } from "@/components/dolphin/dolphin-provider";

export default function PreplyLoginLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <DolphinProvider>{children}</DolphinProvider>;
}

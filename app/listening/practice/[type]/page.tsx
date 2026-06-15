import { redirect } from "next/navigation";
import {
  getListeningPracticeTypeMeta,
  isListeningPracticeTypeSlug,
} from "@/lib/listening-practice-catalog";

export default async function ListeningPracticeTypePage({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;
  if (!isListeningPracticeTypeSlug(type)) {
    redirect("/ielts/listening?view=type");
  }
  const meta = getListeningPracticeTypeMeta(type);
  const label = meta?.label ?? "";
  redirect(
    `/ielts/listening?view=type${label ? `&qt=${encodeURIComponent(label)}` : ""}`,
  );
}

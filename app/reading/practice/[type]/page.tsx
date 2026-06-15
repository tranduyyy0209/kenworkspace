import { redirect } from "next/navigation";
import {
  getReadingPracticeTypeMeta,
  isReadingPracticeTypeSlug,
} from "@/lib/reading-practice-catalog";

export default async function ReadingPracticeTypePage({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  const { type } = await params;
  if (!isReadingPracticeTypeSlug(type)) {
    redirect("/ielts/reading?view=type");
  }
  const meta = getReadingPracticeTypeMeta(type);
  const label = meta?.label ?? "";
  redirect(
    `/ielts/reading?view=type${label ? `&qt=${encodeURIComponent(label)}` : ""}`,
  );
}

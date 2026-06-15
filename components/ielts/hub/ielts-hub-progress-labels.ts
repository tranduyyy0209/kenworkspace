import type { IeltsHubCardProgress } from "@/lib/ielts-hub-card-progress";
import type { TranslationKey } from "@/lib/i18n";

export function formatHubProgressLabels(
  progress: IeltsHubCardProgress,
  t: (key: TranslationKey) => string,
): { primary: string; secondary?: string } {
  const { primary, secondary } = progress;

  const mapPrimary = (value: string): string => {
    if (value === "Done") return t("ieltsHubProgressDone");
    if (value === "Draft") return t("ieltsHubProgressDraft");
    if (value === "Completed") return t("ieltsHubProgressCompleted");
    const bandMatch = /^Band ([\d.]+)$/.exec(value);
    if (bandMatch) {
      return t("ieltsHubOverallBand").replace("{band}", bandMatch[1]!);
    }
    const pctMatch = /^(\d+)%$/.exec(value);
    if (pctMatch) return `${pctMatch[1]}%`;
    const partsMatch = /^(\d+)\/(\d+)$/.exec(value);
    if (partsMatch) return `${partsMatch[1]}/${partsMatch[2]}`;
    return value;
  };

  const mapSecondary = (value: string): string => {
    if (value === "Mock") return t("ieltsHubProgressMock");
    const bandMatch = /^Band ([\d.]+)$/.exec(value);
    if (bandMatch) {
      return t("ieltsHubOverallBand").replace("{band}", bandMatch[1]!);
    }
    return value;
  };

  return {
    primary: mapPrimary(primary),
    secondary: secondary ? mapSecondary(secondary) : undefined,
  };
}

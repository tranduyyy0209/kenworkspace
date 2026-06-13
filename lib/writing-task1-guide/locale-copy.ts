export type GuideLocaleCopy = {
  en: string;
  vi?: string;
};

export function pickGuideCopy(
  copy: GuideLocaleCopy,
  locale: "en" | "vi",
): string {
  return locale === "vi" && copy.vi ? copy.vi : copy.en;
}

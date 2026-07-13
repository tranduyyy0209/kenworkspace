"use client";
import { useState } from "react";
import { toast } from "react-toastify";
import { useI18n } from "@/components/i18n-provider";
import { authFetch, useAuth, useAuthModal } from "@/lib/auth-context";
import type { TranslationKey } from "@/lib/i18n";
import { PortfolioSkillBar } from "@/components/portfolio/skill-bar";

type CvMode = "paste" | "file";

type MatchResult = {
  matchPercentage: number;
  summary: string;
  strengths: string[];
  gaps: string[];
  suggestions: string[];
};

type RewriteResult = {
  rewrittenCv: string;
  notes: string[];
};

const ERROR_CODE_KEYS: Record<string, TranslationKey> = {
  JD_TOO_SHORT: "portfolioCvMatchErrJdShort",
  JD_TOO_LONG: "portfolioCvMatchErrJdShort",
  CV_TOO_SHORT: "portfolioCvMatchErrCvShort",
  CV_TOO_LONG: "portfolioCvMatchErrCvShort",
  CV_FILE_MISSING: "portfolioCvMatchErrFileMissing",
  CV_FILE_TOO_LARGE: "portfolioCvMatchErrFileTooLarge",
  UNSUPPORTED_TYPE: "portfolioCvMatchErrUnsupportedType",
  EMPTY_TEXT: "portfolioCvMatchErrEmptyText",
  PDF_NO_TEXT: "portfolioCvMatchErrPdfNoText",
};

function BulletList({ items, dotClassName }: { items: string[]; dotClassName: string }) {
  if (items.length === 0) return null;
  return (
    <ul className="space-y-2">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${dotClassName}`} />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function CvJdMatchSection() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { openAuthModal } = useAuthModal();
  const [cvMode, setCvMode] = useState<CvMode>("paste");
  const [cvText, setCvText] = useState("");
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [jdText, setJdText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [rewriteLoading, setRewriteLoading] = useState(false);
  const [rewriteResult, setRewriteResult] = useState<RewriteResult | null>(null);
  const [copied, setCopied] = useState(false);

  const canSubmit =
    !loading &&
    jdText.trim().length > 0 &&
    (cvMode === "paste" ? cvText.trim().length > 0 : cvFile !== null);

  function buildForm(action: "match" | "rewrite") {
    const form = new FormData();
    form.set("action", action);
    form.set("cvMode", cvMode);
    form.set("jdText", jdText);
    if (cvMode === "paste") {
      form.set("cvText", cvText);
    } else if (cvFile) {
      form.set("cvFile", cvFile);
    }
    return form;
  }

  async function handleSubmit() {
    if (!canSubmit) return;
    setLoading(true);
    setResult(null);
    setRewriteResult(null);
    try {
      const res = await authFetch("/api/portfolio/cv-match", {
        method: "POST",
        body: buildForm("match"),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { code?: string } | null;
        const key = data?.code ? ERROR_CODE_KEYS[data.code] : undefined;
        toast.error(t(key ?? "portfolioCvMatchErrGeneric"));
        return;
      }
      const data = (await res.json()) as MatchResult;
      setResult(data);
    } catch {
      toast.error(t("portfolioCvMatchErrGeneric"));
    } finally {
      setLoading(false);
    }
  }

  async function handleRewrite() {
    if (!canSubmit || rewriteLoading) return;
    setRewriteLoading(true);
    try {
      const res = await authFetch("/api/portfolio/cv-match", {
        method: "POST",
        body: buildForm("rewrite"),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { code?: string } | null;
        const key = data?.code ? ERROR_CODE_KEYS[data.code] : undefined;
        toast.error(t(key ?? "portfolioCvMatchErrGeneric"));
        return;
      }
      const data = (await res.json()) as RewriteResult;
      setRewriteResult(data);
    } catch {
      toast.error(t("portfolioCvMatchErrGeneric"));
    } finally {
      setRewriteLoading(false);
    }
  }

  async function handleCopyRewrite() {
    if (!rewriteResult) return;
    try {
      await navigator.clipboard.writeText(rewriteResult.rewrittenCv);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("portfolioCvMatchErrGeneric"));
    }
  }

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
        {t("portfolioCvMatchKicker")}
      </p>
      <h1 className="mt-3 text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl dark:text-zinc-100">
        {t("portfolioCvMatchTitle")}
      </h1>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
        {t("portfolioCvMatchDesc")}
      </p>

      {!user ? (
        <div className="mt-8 rounded-xl border border-zinc-300 bg-white/90 p-6 text-center dark:border-zinc-700 dark:bg-zinc-900/40">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("portfolioCvMatchSignInDesc")}</p>
          <button
            type="button"
            onClick={() => openAuthModal()}
            className="mt-4 inline-flex min-h-10 items-center justify-center rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {t("portfolioCtaWorkspace")}
          </button>
        </div>
      ) : (
        <div className="mt-8 space-y-5">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                {t("portfolioCvMatchCvLabel")}
              </label>
              <div className="flex gap-1 rounded-lg border border-zinc-300 p-0.5 text-xs dark:border-zinc-700">
                <button
                  type="button"
                  onClick={() => setCvMode("paste")}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${cvMode === "paste" ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-600 dark:text-zinc-400"}`}
                >
                  {t("portfolioCvMatchModePaste")}
                </button>
                <button
                  type="button"
                  onClick={() => setCvMode("file")}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${cvMode === "file" ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-600 dark:text-zinc-400"}`}
                >
                  {t("portfolioCvMatchModeFile")}
                </button>
              </div>
            </div>
            {cvMode === "paste" ? (
              <textarea
                value={cvText}
                onChange={(e) => setCvText(e.target.value)}
                placeholder={t("portfolioCvMatchCvPlaceholder")}
                rows={6}
                className="w-full rounded-xl border border-zinc-300 bg-white/90 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-100"
              />
            ) : (
              <label className="flex min-h-11 cursor-pointer items-center justify-between rounded-xl border border-dashed border-zinc-300 bg-white/90 px-3 py-2.5 text-sm text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-400">
                <span>{cvFile ? cvFile.name : t("portfolioCvMatchCvFileNone")}</span>
                <span className="rounded-md bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900">
                  {t("portfolioCvMatchCvFilePick")}
                </span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt"
                  className="hidden"
                  onChange={(e) => setCvFile(e.target.files?.[0] ?? null)}
                />
              </label>
            )}
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-zinc-800 dark:text-zinc-200">
              {t("portfolioCvMatchJdLabel")}
            </label>
            <textarea
              value={jdText}
              onChange={(e) => setJdText(e.target.value)}
              placeholder={t("portfolioCvMatchJdPlaceholder")}
              rows={6}
              className="w-full rounded-xl border border-zinc-300 bg-white/90 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-100"
            />
          </div>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-zinc-900 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-zinc-900/10 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:shadow-none dark:hover:bg-zinc-200"
          >
            {loading ? t("portfolioCvMatchSubmitting") : t("portfolioCvMatchSubmit")}
          </button>

          {result && (
            <div className="space-y-6 rounded-xl border border-zinc-300 bg-white/90 p-5 dark:border-zinc-700 dark:bg-zinc-900/40">
              <PortfolioSkillBar title={t("portfolioCvMatchScoreLabel")} percent={result.matchPercentage} />
              <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{result.summary}</p>
              {result.strengths.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                    {t("portfolioCvMatchStrengths")}
                  </h3>
                  <BulletList items={result.strengths} dotClassName="bg-emerald-500" />
                </div>
              )}
              {result.gaps.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                    {t("portfolioCvMatchGaps")}
                  </h3>
                  <BulletList items={result.gaps} dotClassName="bg-amber-500" />
                </div>
              )}
              {result.suggestions.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-sky-600 dark:text-sky-400">
                    {t("portfolioCvMatchSuggestions")}
                  </h3>
                  <BulletList items={result.suggestions} dotClassName="bg-sky-500" />
                </div>
              )}

              <button
                type="button"
                onClick={handleRewrite}
                disabled={rewriteLoading}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-zinc-900 px-4 py-2.5 text-sm font-semibold text-zinc-900 transition hover:bg-zinc-900 hover:text-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-white dark:text-white dark:hover:bg-white dark:hover:text-zinc-900"
              >
                {rewriteLoading ? t("portfolioCvMatchRewriteLoading") : t("portfolioCvMatchRewriteBtn")}
              </button>
            </div>
          )}

          {rewriteResult && (
            <div className="space-y-4 rounded-xl border border-zinc-300 bg-white/90 p-5 dark:border-zinc-700 dark:bg-zinc-900/40">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                  {t("portfolioCvMatchRewriteTitle")}
                </h3>
                <button
                  type="button"
                  onClick={handleCopyRewrite}
                  className="shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  {copied ? t("portfolioCvMatchRewriteCopied") : t("portfolioCvMatchRewriteCopy")}
                </button>
              </div>
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-zinc-100 p-4 text-xs leading-relaxed text-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                {rewriteResult.rewrittenCv}
              </pre>
              {rewriteResult.notes.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                    {t("portfolioCvMatchRewriteNotes")}
                  </h4>
                  <BulletList items={rewriteResult.notes} dotClassName="bg-zinc-400" />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { authFetch } from "@/lib/auth-context";
import { btnPrimary, btnSecondary } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

type ImportResult = {
  total: number;
  inserted: number;
  alreadyImported: number;
  redoable: number;
  cardsInserted: number;
  skippedRows: number[];
};

/** Upload the old "Bảng lỗi IELTS.xlsx". Safe to run twice: imported rows are skipped. */
export function ImportButton({
  onDone,
  primary = false,
  compact = false,
}: {
  onDone: (r: ImportResult) => void;
  primary?: boolean;
  /** Icon only, the name in the tooltip. */
  compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { t, errorText } = useMistakesT();

  const upload = async (file: File) => {
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await authFetch("/api/ielts-mistakes/import", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as ImportResult & { code?: string };
      if (!res.ok) {
        toast.error(errorText(data.code ?? "", "importFailed"));
        return;
      }
      if (data.inserted === 0) {
        toast.info(t("importNothingNew", { n: data.alreadyImported }));
      } else {
        toast.success(
          t("importDone", { mistakes: data.inserted, cards: data.cardsInserted, redoable: data.redoable }),
        );
      }
      onDone(data);
    } catch {
      toast.error(t("importFailed"));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
      />
      <button
        type="button"
        className={primary ? btnPrimary : btnSecondary}
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        title={compact ? t("importButton") : undefined}
        aria-label={compact ? t("importButton") : undefined}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <FileSpreadsheet className="h-4 w-4" aria-hidden />
        )}
        {compact ? null : busy ? t("importing") : t("importButton")}
      </button>
    </>
  );
}

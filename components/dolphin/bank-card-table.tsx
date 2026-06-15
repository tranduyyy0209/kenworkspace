"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { useI18n } from "@/components/i18n-provider";
import {
  DOLPHIN_INPUT_CLASS,
  DOLPHIN_TEXTAREA_MONO_CLASS,
  DOLPHIN_TOOL_SELECT_CLASS,
  DOLPHIN_TOOL_TERTIARY_BTN_CLASS,
  Field,
} from "@/components/dolphin/shared/field";
import { authFetch } from "@/lib/auth-context";
import type { BankCardRow } from "@/lib/dolphin/card-pool-db";
import { parseBankCardBulkText } from "@/lib/dolphin/parse-bank-card-bulk";

type ApiCard = {
  line: string;
  displayName?: string;
  isUsed?: boolean;
  usedProfileId?: string;
  usedProfileName?: string;
  linkedProfiles?: Array<{ profileId: string; profileName: string | null }>;
  createdAt?: string;
};

type DolphinProfileOption = { profileId: string; profileName: string };

function mapApiCard(raw: ApiCard & Record<string, unknown>): BankCardRow {
  const linked = Array.isArray(raw.linkedProfiles)
    ? raw.linkedProfiles
    : Array.isArray(raw.linked_profiles)
      ? (raw.linked_profiles as BankCardRow["linkedProfiles"])
      : [];
  return {
    line: String(raw.line ?? ""),
    displayName: String(raw.displayName ?? raw.display_name ?? ""),
    isUsed: Boolean(raw.isUsed ?? raw.is_used),
    usedProfileId: String(raw.usedProfileId ?? raw.used_profile_id ?? ""),
    usedProfileName: String(raw.usedProfileName ?? raw.used_profile_name ?? ""),
    linkedProfiles: linked.map((p) => ({
      profileId: String(p.profileId ?? ""),
      profileName:
        p.profileName === null || p.profileName === undefined
          ? null
          : String(p.profileName),
    })),
    createdAt: String(raw.createdAt ?? raw.created_at ?? ""),
  };
}

function cardProfileLabel(card: BankCardRow): string {
  if (card.usedProfileName.trim()) return card.usedProfileName.trim();
  if (card.usedProfileId.trim()) return card.usedProfileId.trim();
  if (card.linkedProfiles.length > 0) {
    return card.linkedProfiles
      .map((p) => p.profileName?.trim() || p.profileId)
      .join(", ");
  }
  return "";
}

const TABLE_INPUT_CLASS = `w-full min-w-0 ${DOLPHIN_INPUT_CLASS} !h-10 !text-sm !px-3`;

function BankCardStatusBadge({
  isUsed,
  disabled,
  onChange,
  unusedLabel,
  usedLabel,
}: {
  isUsed: boolean;
  disabled?: boolean;
  onChange: (used: boolean) => void;
  unusedLabel: string;
  usedLabel: string;
}) {
  return (
    <div
      className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100/80 p-0.5 dark:border-zinc-600 dark:bg-zinc-800/80"
      role="group"
      aria-label="Status"
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(false)}
        className={[
          "rounded-md px-2.5 py-1 text-xs font-semibold transition",
          !isUsed
            ? "bg-emerald-500 text-white shadow-sm"
            : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400",
        ].join(" ")}
      >
        {unusedLabel}
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(true)}
        className={[
          "rounded-md px-2.5 py-1 text-xs font-semibold transition",
          isUsed
            ? "bg-zinc-500 text-white shadow-sm dark:bg-zinc-600"
            : "text-zinc-500 hover:text-zinc-700 dark:text-zinc-400",
        ].join(" ")}
      >
        {usedLabel}
      </button>
    </div>
  );
}

const ICON_BTN_CLASS =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-100";

const DANGER_BTN_CLASS =
  "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/40";

export function BankCardTable({
  variant = "section",
  onCountChange,
}: {
  variant?: "section" | "embedded";
  onCountChange?: (count: number) => void;
}) {
  const { t } = useI18n();
  const [cards, setCards] = useState<BankCardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [bulkPaste, setBulkPaste] = useState("");
  const [editingLine, setEditingLine] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editInfo, setEditInfo] = useState("");
  const [editProfileId, setEditProfileId] = useState("");
  const [profiles, setProfiles] = useState<DolphinProfileOption[]>([]);

  const loadProfiles = useCallback(async () => {
    try {
      const res = await authFetch("/api/dolphin/list-profiles", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; profiles?: DolphinProfileOption[] }
        | null;
      if (!res.ok || !data?.ok || !Array.isArray(data.profiles)) return;
      setProfiles(data.profiles);
    }
    catch {
      /* optional */
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/dolphin/card-pool", { cache: "no-store" });
      const data = (await res.json().catch(() => null)) as
        | { cards?: ApiCard[]; error?: string }
        | null;
      if (!res.ok) {
        toast.error(data?.error ?? t("bankCardLoadFailed"));
        return;
      }
      setCards((data?.cards ?? []).map((c) => mapApiCard(c)));
      onCountChange?.((data?.cards ?? []).length);
    } catch {
      toast.error(t("bankCardLoadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t, onCountChange]);

  useEffect(() => {
    void load();
    void loadProfiles();
  }, [load, loadProfiles]);

  const applyCards = (next: ApiCard[] | undefined) => {
    if (next) {
      const mapped = next.map((c) => mapApiCard(c));
      setCards(mapped);
      onCountChange?.(mapped.length);
    }
  };

  const addBulkCards = async () => {
    const entries = parseBankCardBulkText(bulkPaste);
    if (entries.length === 0) {
      toast.error(t("bankCardBulkNoneValid"));
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch("/api/dolphin/card-pool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      });
      const data = (await res.json().catch(() => null)) as
        | { cards?: ApiCard[]; added?: number; error?: string }
        | null;
      if (!res.ok) {
        toast.error(data?.error ?? t("bankCardAddFailed"));
        return;
      }
      applyCards(data?.cards);
      setBulkPaste("");
      const added = data?.added ?? entries.length;
      toast.success(t("bankCardBulkAdded").replace("{n}", String(added)));
    } catch {
      toast.error(t("bankCardAddFailed"));
    } finally {
      setSaving(false);
    }
  };

  const patchCard = async (
    line: string,
    patch: {
      displayName?: string;
      isUsed?: boolean;
      usedProfileId?: string | null;
      usedProfileName?: string | null;
    },
  ) => {
    setSaving(true);
    try {
      const res = await authFetch("/api/dolphin/card-pool", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ line, ...patch }),
      });
      const data = (await res.json().catch(() => null)) as
        | { cards?: ApiCard[]; error?: string }
        | null;
      if (!res.ok) {
        toast.error(data?.error ?? t("bankCardUpdateFailed"));
        return false;
      }
      applyCards(data?.cards);
      return true;
    } catch {
      toast.error(t("bankCardUpdateFailed"));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const deleteCard = async (line: string) => {
    setSaving(true);
    try {
      const res = await authFetch(
        `/api/dolphin/card-pool?line=${encodeURIComponent(line)}`,
        { method: "DELETE" },
      );
      const data = (await res.json().catch(() => null)) as
        | { cards?: ApiCard[]; error?: string }
        | null;
      if (!res.ok) {
        toast.error(data?.error ?? t("bankCardDeleteFailed"));
        return;
      }
      applyCards(data?.cards);
      if (editingLine === line) setEditingLine(null);
      toast.success(t("bankCardDeleted"));
    } catch {
      toast.error(t("bankCardDeleteFailed"));
    } finally {
      setSaving(false);
    }
  };

  const deleteAllCards = async () => {
    if (cards.length === 0) return;
    if (!window.confirm(t("bankCardDeleteAllConfirm"))) return;

    setSaving(true);
    try {
      const res = await authFetch("/api/dolphin/card-pool", { method: "DELETE" });
      const data = (await res.json().catch(() => null)) as
        | { cards?: ApiCard[]; error?: string }
        | null;
      if (!res.ok) {
        toast.error(data?.error ?? t("bankCardDeleteFailed"));
        return;
      }
      applyCards(data?.cards ?? []);
      cancelEdit();
      toast.success(t("bankCardDeleteAllDone"));
    } catch {
      toast.error(t("bankCardDeleteFailed"));
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (card: BankCardRow) => {
    setEditingLine(card.line);
    setEditName(card.displayName);
    setEditInfo(card.line);
    setEditProfileId(card.usedProfileId);
  };

  const cancelEdit = () => {
    setEditingLine(null);
    setEditName("");
    setEditInfo("");
    setEditProfileId("");
  };

  const profilePatchFromId = (profileId: string) => {
    const id = profileId.trim();
    if (!id) {
      return { usedProfileId: null, usedProfileName: null };
    }
    const hit = profiles.find((p) => p.profileId === id);
    return {
      usedProfileId: id,
      usedProfileName: hit?.profileName?.trim() || null,
    };
  };

  const saveEdit = async (card: BankCardRow) => {
    const nextName = editName.trim();
    const nextInfo = editInfo.trim();
    if (!nextInfo) {
      toast.error(t("bankCardNeedInfo"));
      return;
    }

    if (nextInfo === card.line) {
      const profilePatch = profilePatchFromId(editProfileId);
      const ok = await patchCard(card.line, {
        displayName: nextName,
        ...profilePatch,
        ...(editProfileId.trim() ? { isUsed: true } : {}),
      });
      if (ok) {
        cancelEdit();
        toast.success(t("bankCardEditSaved"));
      }
      return;
    }

    setSaving(true);
    try {
      const resDel = await authFetch(
        `/api/dolphin/card-pool?line=${encodeURIComponent(card.line)}`,
        { method: "DELETE" },
      );
      if (!resDel.ok) {
        toast.error(t("bankCardUpdateFailed"));
        return;
      }

      const resAdd = await authFetch("/api/dolphin/card-pool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entries: [{ line: nextInfo, displayName: nextName }],
        }),
      });
      const addData = (await resAdd.json().catch(() => null)) as
        | { cards?: ApiCard[]; error?: string }
        | null;
      if (!resAdd.ok) {
        toast.error(addData?.error ?? t("bankCardUpdateFailed"));
        await load();
        return;
      }

      if (card.isUsed) {
        const profilePatch = profilePatchFromId(editProfileId);
        await authFetch("/api/dolphin/card-pool", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            line: nextInfo,
            isUsed: true,
            ...profilePatch,
          }),
        });
      }

      const reload = await authFetch("/api/dolphin/card-pool", {
        cache: "no-store",
      });
      const reloadData = (await reload.json().catch(() => null)) as
        | { cards?: ApiCard[] }
        | null;
      applyCards(reloadData?.cards ?? addData?.cards);
      cancelEdit();
      toast.success(t("bankCardEditSaved"));
    } catch {
      toast.error(t("bankCardUpdateFailed"));
    } finally {
      setSaving(false);
    }
  };

  const Wrapper = variant === "section" ? "section" : "div";
  const shellClass =
    variant === "section"
      ? "mt-2 rounded-2xl border border-zinc-200/90 bg-zinc-50/40 p-4 sm:p-5 dark:border-zinc-700/80 dark:bg-zinc-900/25"
      : "";

  return (
    <Wrapper className={shellClass || undefined}>
      {variant === "section" ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {t("bankCardTableTitle")}
            </h3>
            {!loading ? (
              <span className="rounded-full bg-zinc-200/80 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300">
                {cards.length}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void deleteAllCards()}
              disabled={loading || saving || cards.length === 0}
              className={DANGER_BTN_CLASS}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("bankCardDeleteAll")}
            </button>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading || saving}
              className={ICON_BTN_CLASS}
              title={t("bankCardRefresh")}
              aria-label={t("bankCardRefresh")}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      ) : (
        <div className="mb-4 flex justify-end gap-1">
          <button
            type="button"
            onClick={() => void deleteAllCards()}
            disabled={loading || saving || cards.length === 0}
            className={DANGER_BTN_CLASS}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t("bankCardDeleteAll")}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading || saving}
            className={ICON_BTN_CLASS}
            title={t("bankCardRefresh")}
            aria-label={t("bankCardRefresh")}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      )}

      <div className="mb-4 rounded-xl border border-zinc-200/90 bg-white p-4 shadow-sm dark:border-zinc-700/90 dark:bg-zinc-900/50">
        <div className="flex flex-col gap-3">
          <Field label={t("bankCardBulkPasteLabel")}>
            <textarea
              value={bulkPaste}
              onChange={(e) => setBulkPaste(e.target.value)}
              placeholder={t("bankCardBulkPastePlaceholder")}
              disabled={saving}
              rows={5}
              spellCheck={false}
              className={DOLPHIN_TEXTAREA_MONO_CLASS}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  void addBulkCards();
                }
              }}
            />
          </Field>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t("bankCardBulkPasteHint")}
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void addBulkCards()}
              disabled={saving || !bulkPaste.trim()}
              className={`${DOLPHIN_TOOL_TERTIARY_BTN_CLASS} min-w-[7.5rem]`}
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              {t("bankCardBulkAdd")}
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-sm dark:border-zinc-700/90 dark:bg-zinc-900/40">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/90 dark:border-zinc-700 dark:bg-zinc-800/50">
                <th className="w-14 px-4 py-3 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t("bankCardColStt")}
                </th>
                <th className="min-w-[9rem] px-4 py-3 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t("bankCardColName")}
                </th>
                <th className="min-w-[12rem] px-4 py-3 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t("bankCardColInfo")}
                </th>
                <th className="min-w-[10rem] px-4 py-3 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t("bankCardColProfile")}
                </th>
                <th className="min-w-[9.5rem] px-4 py-3 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t("bankCardColCondition")}
                </th>
                <th className="w-32 px-4 py-3 text-right text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t("bankCardColActions")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              ) : cards.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-zinc-500">
                    {t("bankCardEmpty")}
                  </td>
                </tr>
              ) : (
                cards.map((card, index) => {
                  const isEditing = editingLine === card.line;
                  return (
                    <tr
                      key={card.line}
                      className={[
                        "transition-colors",
                        isEditing
                          ? "bg-sky-50/60 dark:bg-sky-950/20"
                          : "hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30",
                      ].join(" ")}
                    >
                      <td className="px-4 py-3 text-sm tabular-nums text-zinc-400">
                        {index + 1}
                      </td>
                      <td className="px-4 py-3">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            disabled={saving}
                            className={TABLE_INPUT_CLASS}
                            placeholder={t("bankCardNamePlaceholder")}
                          />
                        ) : (
                          <span className="font-medium text-zinc-900 dark:text-zinc-100">
                            {card.displayName || (
                              <span className="text-zinc-400">—</span>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editInfo}
                            onChange={(e) => setEditInfo(e.target.value)}
                            disabled={saving}
                            className={`${TABLE_INPUT_CLASS} font-mono`}
                            placeholder={t("bankCardInfoPlaceholder")}
                            spellCheck={false}
                          />
                        ) : (
                          <code className="inline-block max-w-full truncate rounded-md bg-zinc-100 px-2.5 py-1 font-mono text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                            {card.line}
                          </code>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isEditing ? (
                          <select
                            value={editProfileId}
                            onChange={(e) => setEditProfileId(e.target.value)}
                            disabled={saving}
                            className={`${DOLPHIN_TOOL_SELECT_CLASS} !h-10 !text-sm`}
                          >
                            <option value="">{t("bankCardProfileNone")}</option>
                            {profiles.map((p) => (
                              <option key={p.profileId} value={p.profileId}>
                                {p.profileName || p.profileId}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className="block max-w-[14rem] truncate text-sm text-zinc-700 dark:text-zinc-300"
                            title={
                              !card.isUsed && card.linkedProfiles.length > 0
                                ? t("bankCardProfileAutoLinked")
                                : undefined
                            }
                          >
                            {cardProfileLabel(card) || (
                              <span className="text-zinc-400">—</span>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <BankCardStatusBadge
                          isUsed={card.isUsed}
                          disabled={saving || isEditing}
                          unusedLabel={t("bankCardUnused")}
                          usedLabel={t("bankCardUsed")}
                          onChange={(used) => {
                            if (!used) {
                              void patchCard(card.line, { isUsed: false });
                              return;
                            }
                            const profilePatch = card.usedProfileId
                              ? profilePatchFromId(card.usedProfileId)
                              : card.linkedProfiles[0]
                                ? {
                                    usedProfileId: card.linkedProfiles[0]!.profileId,
                                    usedProfileName: card.linkedProfiles[0]!.profileName,
                                  }
                                : {};
                            void patchCard(card.line, {
                              isUsed: true,
                              ...profilePatch,
                            });
                          }}
                        />
                      </td>
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void saveEdit(card)}
                                className="inline-flex h-9 items-center rounded-lg bg-zinc-900 px-3 text-xs font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                              >
                                {t("bankCardSave")}
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={cancelEdit}
                                className="inline-flex h-9 items-center rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
                              >
                                {t("cancel")}
                              </button>
                            </>
                          ) : (
                            <div className="inline-flex items-center rounded-lg border border-zinc-200/90 bg-zinc-50/50 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/40">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => startEdit(card)}
                                title={t("bankCardEdit")}
                                aria-label={t("bankCardEdit")}
                                className={`${ICON_BTN_CLASS} !h-8 !w-8`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void deleteCard(card.line)}
                                title={t("bankCardDelete")}
                                aria-label={t("bankCardDelete")}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-red-500 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Wrapper>
  );
}

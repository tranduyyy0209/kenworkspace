"use client";

import { useCallback, useEffect, useState } from "react";
import { BulkCreateForm, type BulkRunState } from "@/components/dolphin/bulk-create-form";
import { DolphinOpenProfileView } from "@/components/dolphin/dolphin-open-profile-view";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import { authFetch, useAuth } from "@/lib/auth-context";
import type { BulkCreateFormValues } from "@/lib/dolphin/types";
import type { Subject } from "@/lib/preply-chat-scenario";

export default function DolphinBulkCreatePage() {
  const { user } = useAuth();
  const [subject, setSubject] = useState<Subject | undefined>(undefined);
  const [lessonStartInput, setLessonStartInput] = useState("");
  const [tutorProfileId, setTutorProfileId] = useState("");
  const [studentProfileId, setStudentProfileId] = useState("");
  const [studentCatalogSendInput, setStudentCatalogSendInput] = useState("");
  const [studentSendInput, setStudentSendInput] = useState("");
  const [bulkRunState, setBulkRunState] = useState<BulkRunState | null>(null);

  const [dolphinProfiles, setDolphinProfiles] = useState<DolphinProfileOption[] | null>(null);

  const loadProfiles = useCallback(async () => {
    if (!user) return;
    try {
      const res = await authFetch("/api/dolphin/list-profiles");
      const json = (await res.json().catch(() => null)) as { ok: true; profiles: DolphinProfileOption[] } | { ok: false } | null;
      if (json?.ok) setDolphinProfiles(json.profiles);
    } catch { /* ignore */ }
  }, [user]);

  useEffect(() => { void loadProfiles(); }, [loadProfiles]);

  function handleFormChange(values: BulkCreateFormValues) {
    setLessonStartInput(values.lessonStartInput);
    setTutorProfileId(values.selectedTutorProfileId);
    setStudentProfileId(values.studentProfileId);
    setStudentCatalogSendInput(values.studentCatalogSendInput);
    setStudentSendInput(values.studentSendInput);
  }

  return (
    <section className="mx-auto w-full max-w-6xl rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <h1 className="mb-6 text-center text-xl font-semibold text-zinc-900 dark:text-zinc-50">
        Dolphin
      </h1>
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <BulkCreateForm
          onSubjectChange={(s) => setSubject(s as Subject | undefined)}
          onValuesChange={handleFormChange}
          onBulkRunState={setBulkRunState}
          dolphinProfiles={dolphinProfiles}
        />
        <hr className="border-zinc-200 dark:border-zinc-700" />
        <DolphinOpenProfileView
          variant="embedded"
          flat
          subject={subject}
          lessonStartInput={lessonStartInput}
          tutorProfileId={tutorProfileId}
          studentProfileId={studentProfileId}
          studentCatalogSendInput={studentCatalogSendInput}
          studentSendInput={studentSendInput}
          dolphinProfiles={dolphinProfiles}
          bulkRunState={bulkRunState}
        />
      </div>
    </section>
  );
}

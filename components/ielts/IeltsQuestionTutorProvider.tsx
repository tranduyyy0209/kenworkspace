"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import type { IeltsQuestionTutorContextPayload } from "@/lib/ielts-question-tutor-types";

type Builder = (questionNumber: number) => IeltsQuestionTutorContextPayload | null;

const IeltsQuestionTutorContext = createContext<Builder | null>(null);

export function IeltsQuestionTutorProvider({
  buildContext,
  children,
}: {
  buildContext: Builder;
  children: ReactNode;
}) {
  const stable = useCallback(
    (qNum: number) => buildContext(qNum),
    [buildContext],
  );
  const value = useMemo(() => stable, [stable]);
  return (
    <IeltsQuestionTutorContext.Provider value={value}>
      {children}
    </IeltsQuestionTutorContext.Provider>
  );
}

export function useIeltsQuestionTutorBuilder(): Builder | null {
  return useContext(IeltsQuestionTutorContext);
}

export function useIeltsQuestionTutorContext(
  questionNumber: number,
): IeltsQuestionTutorContextPayload | null {
  const build = useContext(IeltsQuestionTutorContext);
  if (!build) return null;
  return build(questionNumber);
}

export function useIeltsQuestionTutorAvailable(): boolean {
  return useContext(IeltsQuestionTutorContext) != null;
}

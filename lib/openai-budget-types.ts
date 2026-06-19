export type OpenAiBudgetStatus = {
  enabled: boolean;
  date: string;
  spentUsd: number;
  budgetUsd: number;
  remainingUsd: number;
  exceeded: boolean;
  /** True when the signed-in user may call OpenAI-backed APIs. */
  hasAccess: boolean;
};

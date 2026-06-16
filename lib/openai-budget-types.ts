export type OpenAiBudgetStatus = {
  enabled: boolean;
  date: string;
  spentUsd: number;
  budgetUsd: number;
  remainingUsd: number;
  exceeded: boolean;
};

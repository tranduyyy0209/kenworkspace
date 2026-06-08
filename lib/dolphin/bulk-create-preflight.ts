import type { NameParseError, ProxyParseError, UrlParseError } from "@/lib/dolphin/types";
import type { TranslationKey } from "@/lib/i18n";

export type BulkPreflightStepStatus = "ok" | "pending" | "error";

export type BulkPreflightStep = {
  id: "ref_link" | "proxy" | "profile_name" | "mail" | "pairing";
  label: string;
  status: BulkPreflightStepStatus;
  hint?: string;
};

export type BulkPreflightMessages = {
  stepRefLink: string;
  stepProfileName: string;
  stepProxy: string;
  stepMail: string;
  stepPairing: string;
  refPending: string;
  refOk: string;
  refErrorLine: (line: number, reason: string) => string;
  profilePending: string;
  profilePendingFarm: string;
  profileOk: (count: number) => string;
  profileErrorLine: (line: number, reason: string) => string;
  proxyPending: string;
  proxyOk: (count: number) => string;
  proxyErrorLine: (line: number, reason: string) => string;
  mailOptional: string;
  mailOk: (count: number) => string;
  mailMismatch: (mail: number, profiles: number) => string;
  pairingOk: string;
  pairingNameProxy: (names: number, proxies: number) => string;
  pairingRefProfile: (refs: number, profiles: number) => string;
};

export const bulkPreflightMessagesEn: BulkPreflightMessages = {
  stepRefLink: "Preply ref link",
  stepProfileName: "Profile name",
  stepProxy: "Proxy",
  stepMail: "Mail / Notes",
  stepPairing: "Row counts",
  refPending: "Click Get link or paste ref below",
  refOk: "Ref link ready",
  refErrorLine: (line, reason) => `Line ${line}: ${reason}`,
  profilePending: "Select a Farm profile",
  profilePendingFarm: "Auto-filled when Farm is selected",
  profileOk: (count) => `${count} profile${count === 1 ? "" : "s"}`,
  profileErrorLine: (line, reason) => `Line ${line}: ${reason}`,
  proxyPending: "Fetch proxy or paste one",
  proxyOk: (count) => `${count} proxy${count === 1 ? "" : "es"}`,
  proxyErrorLine: (line, reason) => `Line ${line}: ${reason}`,
  mailOptional: "Optional",
  mailOk: (count) => `${count} line${count === 1 ? "" : "s"}`,
  mailMismatch: (mail, profiles) => `${mail} mail line(s) ≠ ${profiles} profile(s)`,
  pairingOk: "Names, proxies, and ref counts match",
  pairingNameProxy: (names, proxies) => `${names} name(s) ≠ ${proxies} proxy/proxies`,
  pairingRefProfile: (refs, profiles) => `${refs} ref(s) ≠ ${profiles} profile(s)`,
};

export function bulkPreflightMessagesFromT(
  t: (key: TranslationKey) => string,
): BulkPreflightMessages {
  const fmt = (template: string, params: Record<string, string | number>) => {
    let out = template;
    for (const [key, value] of Object.entries(params)) {
      out = out.split(`{${key}}`).join(String(value));
    }
    return out;
  };
  return {
    stepRefLink: t("dolphinBulkStepRefLink"),
    stepProfileName: t("dolphinBulkStepProfileName"),
    stepProxy: t("dolphinBulkStepProxy"),
    stepMail: t("dolphinBulkStepMail"),
    stepPairing: t("dolphinBulkStepPairing"),
    refPending: t("dolphinBulkRefPending"),
    refOk: t("dolphinBulkRefOk"),
    refErrorLine: (line, reason) =>
      fmt(t("dolphinBulkRefErrorLine"), { line, reason }),
    profilePending: t("dolphinBulkProfilePending"),
    profilePendingFarm: t("dolphinBulkProfilePendingFarm"),
    profileOk: (count) => fmt(t("dolphinBulkProfileOk"), { count }),
    profileErrorLine: (line, reason) =>
      fmt(t("dolphinBulkProfileErrorLine"), { line, reason }),
    proxyPending: t("dolphinBulkProxyPending"),
    proxyOk: (count) => fmt(t("dolphinBulkProxyOk"), { count }),
    proxyErrorLine: (line, reason) =>
      fmt(t("dolphinBulkProxyErrorLine"), { line, reason }),
    mailOptional: t("dolphinBulkMailOptional"),
    mailOk: (count) => fmt(t("dolphinBulkMailOk"), { count }),
    mailMismatch: (mail, profiles) =>
      fmt(t("dolphinBulkMailMismatch"), { mail, profiles }),
    pairingOk: t("dolphinBulkPairingOk"),
    pairingNameProxy: (names, proxies) =>
      fmt(t("dolphinBulkPairingNameProxy"), { names, proxies }),
    pairingRefProfile: (refs, profiles) =>
      fmt(t("dolphinBulkPairingRefProfile"), { refs, profiles }),
  };
}

export function buildBulkCreatePreflightSteps(input: {
  selectedFarmProfileId: string;
  parsedNames: string[];
  parsedProxies: unknown[];
  parsedNotes: string[];
  parsedRefLinks: (string | undefined)[];
  nameErrors: NameParseError[];
  proxyErrors: ProxyParseError[];
  refLinkErrors: UrlParseError[];
  messages: BulkPreflightMessages;
}): { steps: BulkPreflightStep[]; blockingMessage: string | null } {
  const m = input.messages;
  const steps: BulkPreflightStep[] = [];
  const farmSelected = Boolean(input.selectedFarmProfileId?.trim());

  if (farmSelected) {
    if (input.refLinkErrors.length > 0) {
      const first = input.refLinkErrors[0]!;
      steps.push({
        id: "ref_link",
        label: m.stepRefLink,
        status: "error",
        hint: m.refErrorLine(first.line, first.reason),
      });
    } else if (input.parsedRefLinks.length === 0) {
      steps.push({
        id: "ref_link",
        label: m.stepRefLink,
        status: "pending",
        hint: m.refPending,
      });
    } else {
      steps.push({
        id: "ref_link",
        label: m.stepRefLink,
        status: "ok",
        hint: m.refOk,
      });
    }
  }

  if (input.nameErrors.length > 0) {
    const first = input.nameErrors[0]!;
    steps.push({
      id: "profile_name",
      label: m.stepProfileName,
      status: "error",
      hint: m.profileErrorLine(first.line, first.reason),
    });
  } else if (input.parsedNames.length === 0) {
    steps.push({
      id: "profile_name",
      label: m.stepProfileName,
      status: "pending",
      hint: farmSelected ? m.profilePendingFarm : m.profilePending,
    });
  } else {
    steps.push({
      id: "profile_name",
      label: m.stepProfileName,
      status: "ok",
      hint: m.profileOk(input.parsedNames.length),
    });
  }

  if (input.proxyErrors.length > 0) {
    const first = input.proxyErrors[0]!;
    steps.push({
      id: "proxy",
      label: m.stepProxy,
      status: "error",
      hint: m.proxyErrorLine(first.line, first.reason),
    });
  } else if (input.parsedProxies.length === 0) {
    steps.push({
      id: "proxy",
      label: m.stepProxy,
      status: "pending",
      hint: m.proxyPending,
    });
  } else {
    steps.push({
      id: "proxy",
      label: m.stepProxy,
      status: "ok",
      hint: m.proxyOk(input.parsedProxies.length),
    });
  }

  const mailLines = input.parsedNotes.length;
  if (mailLines > 0 && mailLines !== input.parsedNames.length) {
    steps.push({
      id: "mail",
      label: m.stepMail,
      status: "error",
      hint: m.mailMismatch(mailLines, input.parsedNames.length),
    });
  } else {
    steps.push({
      id: "mail",
      label: m.stepMail,
      status: "ok",
      hint: mailLines > 0 ? m.mailOk(mailLines) : m.mailOptional,
    });
  }

  if (
    input.parsedNames.length > 0 &&
    input.parsedProxies.length > 0 &&
    input.parsedNames.length !== input.parsedProxies.length
  ) {
    steps.push({
      id: "pairing",
      label: m.stepPairing,
      status: "error",
      hint: m.pairingNameProxy(
        input.parsedNames.length,
        input.parsedProxies.length,
      ),
    });
  } else if (
    input.parsedRefLinks.length > 0 &&
    input.parsedNames.length > 0 &&
    input.parsedRefLinks.length !== input.parsedNames.length
  ) {
    steps.push({
      id: "pairing",
      label: m.stepPairing,
      status: "error",
      hint: m.pairingRefProfile(
        input.parsedRefLinks.length,
        input.parsedNames.length,
      ),
    });
  } else if (
    input.parsedNames.length > 0 &&
    input.parsedProxies.length > 0 &&
    (!farmSelected || input.parsedRefLinks.length > 0)
  ) {
    steps.push({
      id: "pairing",
      label: m.stepPairing,
      status: "ok",
      hint: m.pairingOk,
    });
  }

  const requiredPending = new Set<BulkPreflightStep["id"]>([
    "ref_link",
    "profile_name",
    "proxy",
  ]);
  const blocker = steps.find(
    (s) =>
      s.status === "error" ||
      (s.status === "pending" && requiredPending.has(s.id)),
  );
  const blockingMessage = blocker
    ? `${blocker.label}: ${blocker.hint ?? ""}`
    : null;

  return { steps, blockingMessage };
}

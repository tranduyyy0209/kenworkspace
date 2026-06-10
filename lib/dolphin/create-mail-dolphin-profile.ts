"use client";

import { DolphinClient, describeFetchError } from "@/lib/dolphin/client";
import {
  diversifiedCanvasWebgl,
  randomCpuMemoryPair,
  randomDolphinBrowserVersion,
  randomDolphinPlatform,
  randomDoNotTrack,
  randomWindowsOsVersion,
} from "@/lib/dolphin/profile-diversity";
import { randomUsProfileGeo } from "@/lib/dolphin/profile-us-geo";
import { normalizeProfileNotesContent } from "@/lib/dolphin/parse-profile-login-creds";
import type {
  DolphinCreateProfilePayload,
  ParsedProxy,
} from "@/lib/dolphin/types";

export type CreateMailDolphinProfileInput = {
  name: string;
  proxy: ParsedProxy;
  notesPipeLine?: string;
  signal?: AbortSignal;
};

export type CreateMailDolphinProfileResult =
  | { ok: true; profileId: string }
  | { ok: false; reason: string };

export function mailProfileNameFromEmail(email: string): string {
  const local = email.split("@")[0]?.trim() || "mail";
  const safe = local.replace(/[^\w.-]/g, "_").slice(0, 40);
  return `Mail ${safe}`;
}

export async function createMailDolphinProfile(
  input: CreateMailDolphinProfileInput,
): Promise<CreateMailDolphinProfileResult> {
  const client = new DolphinClient(
    input.signal ?? new AbortController().signal,
  );

  const platform = randomDolphinPlatform();
  const browserVersion = randomDolphinBrowserVersion();
  const { cpu, memory } = randomCpuMemoryPair();
  const { canvas, webgl } = diversifiedCanvasWebgl();
  const doNotTrack = randomDoNotTrack();
  const osVersion = platform === "windows" ? randomWindowsOsVersion() : undefined;

  const fp = await client.generateFingerprint(platform, browserVersion);
  if (!fp.ok) {
    return { ok: false, reason: describeFetchError(fp.error) };
  }

  const wi = await client.generateWebglInfo(platform);
  if (!wi.ok) {
    return { ok: false, reason: describeFetchError(wi.error) };
  }

  const usGeo = randomUsProfileGeo();
  const payload: DolphinCreateProfilePayload = {
    name: input.name,
    platform,
    browserType: "anty",
    useragent: { mode: "manual", value: fp.data.useragent },
    mainWebsite: "",
    webrtc: { mode: "altered", ipAddress: null },
    canvas,
    webgl,
    webglInfo: wi.data,
    timezone: usGeo.timezone,
    geolocation: usGeo.geolocation,
    locale: { mode: "manual", value: "en" },
    cpu: { mode: "manual", value: cpu },
    memory: { mode: "manual", value: memory },
    doNotTrack,
    ...(osVersion ? { osVersion } : {}),
    proxy: {
      name: `${input.proxy.type}://${input.proxy.host}:${input.proxy.port}`,
      type: input.proxy.type,
      host: input.proxy.host,
      port: String(input.proxy.port),
      login: input.proxy.user,
      password: input.proxy.pass,
    },
  };

  const notes = input.notesPipeLine?.trim();
  if (notes) {
    const pipeLine =
      normalizeProfileNotesContent(notes)?.pipeLine ??
      notes
        .split("|")
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
        .join("|");
    payload.notes = {
      content: pipeLine,
      color: "blue",
      style: "text",
    };
  }

  const created = await client.createProfile(payload);
  if (!created.ok) {
    return { ok: false, reason: describeFetchError(created.error) };
  }

  return { ok: true, profileId: created.data.profileId };
}

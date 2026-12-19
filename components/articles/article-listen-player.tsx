"use client";

import { Pause, Play, SkipBack, SkipForward, Volume2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useI18n } from "@/components/i18n-provider";
import { TtsVoiceSelect } from "@/components/tts/tts-voice-select";
import { useTtsVoicePreference } from "@/hooks/use-tts-voice-preference";
import { ArticleListenSeekBar } from "@/components/articles/article-listen-seek-bar";
import { ArticleListenSpeedSelect } from "@/components/articles/article-listen-speed-select";
import {
  articleGoogleSpeechSupported,
  startArticleGoogleSpeech,
  type ArticleGoogleSpeechHandle,
} from "@/lib/article-google-speech";
import {
  articleBrowserSpeechSupported,
  startArticleBrowserSpeech,
  type ArticleBrowserSpeechHandle,
} from "@/lib/article-browser-speech";
import {
  articleAzureSpeechSupported,
  fetchAzureTtsUrl,
  fetchGoogleSentenceTtsUrl,
  googleSentenceTtsCached,
  startArticleAzureSpeech,
  type ArticleAzureSpeechHandle,
} from "@/lib/article-azure-speech";
import { plainTextForSpeech } from "@/lib/english-speech";
import { cancelKokoroRequests, fetchKokoroTtsUrl, kokoroTtsCached, kokoroTtsReady, probeLocalKokoro, warmKokoroTts } from "@/lib/kokoro-tts-client";
import {
  buildArticleListenPlan,
  countArticleListenMarkers,
  resolveArticleListenPlan,
  injectArticleListenMarkers,
  setActiveArticleListenSentence,
} from "@/lib/article-listen-dom";
import { buildArticleListenTimeline, chunkTextForTts, mapTtsChunksToSentenceRanges } from "@/lib/article-tts-text";
import {
  buildOpenAiGlobalSentenceTimeline,
  findSentenceAtGlobalTime,
  getOpenAiTimelineDuration,
  globalTimeToChunkPosition,
  probeAudioBlobDuration,
} from "@/lib/article-openai-audio-timeline";
import {
  articleTtsAvailable,
  startArticleTtsStream,
  type ArticleTtsProgress,
  type ArticleTtsStream,
} from "@/lib/article-tts-client";
import { TTS_VOICE_CHANGE_EVENT, clampPlaybackRate, readTtsVoicePrefs, resolveTtsEngineForPlayback } from "@/lib/tts-voice-preference";
import type { TtsVoicePrefs } from "@/lib/tts-voice-preference";
import { formatMediaTime } from "@/lib/format-media-time";

const SPEECH_WPM = 150;

function estimateSpeechDurationSec(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, (words / SPEECH_WPM) * 60);
}

type Props = {
  cacheKey: string;
  title: string;
  html: string;
  articleBodyRef: RefObject<HTMLDivElement | null>;
  /** Page wires ArticleReadBody.onContentReady → this ref. */
  bodyContentReadyRef?: RefObject<(() => void) | null>;
  compact?: boolean;
};

type ListenState = "idle" | "playing" | "paused" | "buffering";

export function ArticleListenPlayer({
  cacheKey,
  title,
  html,
  articleBodyRef,
  bodyContentReadyRef,
  compact = false,
}: Props) {
  const { t } = useI18n();
  const { prefs: ttsPrefs } = useTtsVoicePreference();
  const [planReady, setPlanReady] = useState(0);
  const [openAiReady, setOpenAiReady] = useState<boolean | null>(null);
  const [listenState, setListenState] = useState<ListenState>("idle");
  const [listenProgressIdx, setListenProgressIdx] = useState(-1);
  const listenStateRef = useRef<ListenState>("idle");
  listenStateRef.current = listenState;
  const listenProgressIdxRef = useRef(-1);
  listenProgressIdxRef.current = listenProgressIdx;
  const resumeAfterVoiceChangeRef = useRef(false);
  const [voiceChangeTick, setVoiceChangeTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<ArticleTtsStream | null>(null);
  const browserSpeechRef = useRef<ArticleBrowserSpeechHandle | null>(null);
  const googleSpeechRef = useRef<ArticleGoogleSpeechHandle | null>(null);
  const azureSpeechRef = useRef<ArticleAzureSpeechHandle | null>(null);
  const browserSentenceIdxRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const chunkUrlsRef = useRef<string[]>([]);
  const chunkDurationsRef = useRef<number[]>([]);
  const playingChunkRef = useRef(0);
  const stoppedRef = useRef(false);
  const pausedRef = useRef(false);
  const prevActiveRef = useRef(-1);
  const streamKeyRef = useRef("");
  const lastHighlightGlobalRef = useRef(-1);
  const [scrubProgress, setScrubProgress] = useState<number | null>(null);
  const [openAiClock, setOpenAiClock] = useState(0);
  const [durationRevision, setDurationRevision] = useState(0);
  const [volume, setVolume] = useState(1);
  const [ttsProgress, setTtsProgress] = useState<ArticleTtsProgress | null>(
    null,
  );
  const [bodyContentGen, setBodyContentGen] = useState(0);
  const [browserProgressIdx, setBrowserProgressIdx] = useState(0);
  const [browserSubTime, setBrowserSubTime] = useState(0);

  const listenPlan = useMemo(() => {
    void planReady;
    void bodyContentGen;
    return resolveArticleListenPlan(articleBodyRef.current, title, html);
  }, [title, html, articleBodyRef, planReady, bodyContentGen]);

  const speechText = listenPlan?.speechText ?? "";
  const allSentences = listenPlan?.allSentences ?? [];
  const titleSentenceCount = listenPlan?.titleSentences.length ?? 0;
  const chunkTexts = useMemo(() => chunkTextForTts(speechText), [speechText]);
  const playbackRateForEstimate = clampPlaybackRate(ttsPrefs.playbackRate);
  // Estimates are at 1x; local speech engines play faster/slower than that.
  const sentenceDurations = useMemo(
    () => allSentences.map((s) => estimateSpeechDurationSec(s) / playbackRateForEstimate),
    [allSentences, playbackRateForEstimate],
  );
  const suppressFollowScrollUntilRef = useRef(0);

  const playbackEngine = useMemo(
    () =>
      resolveTtsEngineForPlayback(
        openAiReady === true,
        ttsPrefs.engine,
      ),
    [openAiReady, ttsPrefs.engine],
  );
  const useBrowserPlayback = playbackEngine === "browser";
  const useGooglePlayback = playbackEngine === "google";
  const useKokoroPlayback = playbackEngine === "kokoro";
  // Kokoro uses the same sentence-by-sentence audio player as Microsoft voices.
  const useAzurePlayback = playbackEngine === "azure" || useKokoroPlayback;
  // Check the Kokoro server on the Mac while the reader is still on the first lines.
  useEffect(() => {
    if (useKokoroPlayback) warmKokoroTts();
  }, [useKokoroPlayback]);
  // Start making the first sentences as soon as the article is open, so Play
  // starts at once and there is a buffer before any long sentence.
  const firstSentencesKey = allSentences.slice(0, 3).join("\u0001");
  useEffect(() => {
    if (!useKokoroPlayback || !firstSentencesKey) return;
    const voice = ttsPrefs.kokoroVoice;
    void probeLocalKokoro().then((ok) => {
      if (!ok) return;
      for (const s of firstSentencesKey.split("\u0001")) {
        const spoken = plainTextForSpeech(s);
        if (spoken) fetchKokoroTtsUrl(spoken, voice).catch(() => {});
      }
    });
  }, [useKokoroPlayback, firstSentencesKey, ttsPrefs.kokoroVoice]);
  const useLocalSpeechPlayback = useBrowserPlayback || useGooglePlayback || useAzurePlayback;
  const playbackRate = clampPlaybackRate(ttsPrefs.playbackRate);

  // We intentionally avoid auto-prefetching audio chunks to minimize token spend.

  const injectedKeyRef = useRef("");
  const bodySyncedKeyRef = useRef("");

  const tryInjectListenMarkers = useCallback(() => {
    if (!html) return false;
    const root = articleBodyRef.current;
    if (!root?.textContent?.trim()) return false;

    if (countArticleListenMarkers(root) > 0) return true;

    const plan = buildArticleListenPlan(root, title);
    if (!plan?.bodySentences.length) return false;

    const injected = injectArticleListenMarkers(root, plan.bodySentences);
    if (injected <= 0) return false;

    const injectKey = `${cacheKey}:${html.length}:${html.slice(0, 64)}`;
    if (injectedKeyRef.current !== injectKey) {
      injectedKeyRef.current = injectKey;
      setPlanReady((n) => n + 1);
    }
    return true;
  }, [articleBodyRef, cacheKey, html, title]);

  const onArticleBodyReady = useCallback(() => {
    setBodyContentGen((n) => n + 1);
    tryInjectListenMarkers();
  }, [tryInjectListenMarkers]);

  useEffect(() => {
    const needsOpenAi =
      ttsPrefs.engine === "openai" ||
      (ttsPrefs.engine === "auto" && !articleBrowserSpeechSupported());
    if (!needsOpenAi) {
      setOpenAiReady(false);
      return;
    }
    void articleTtsAvailable().then(setOpenAiReady);
  }, [ttsPrefs.engine]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = volume;
  }, [volume]);

  // Poll local speech audio position every 200ms for smooth timer display
  useEffect(() => {
    if (!useLocalSpeechPlayback || listenState === "idle") {
      setBrowserSubTime(0);
      return;
    }
    // Paused: keep the position where it stopped.
    if (listenState !== "playing") return;
    const id = window.setInterval(() => {
      const t = useAzurePlayback
        ? (azureSpeechRef.current?.getCurrentTime() ?? 0)
        : useGooglePlayback
          ? (googleSpeechRef.current?.getCurrentTime() ?? 0)
          : 0;
      setBrowserSubTime(t);
    }, 200);
    return () => window.clearInterval(id);
  }, [listenState, useLocalSpeechPlayback, useAzurePlayback, useGooglePlayback]);

  useLayoutEffect(() => {
    if (!bodyContentReadyRef) return;
    bodyContentReadyRef.current = onArticleBodyReady;

    // ArticleReadBody often paints before this dynamic chunk finishes loading.
    const syncKey = `${cacheKey}:${html.length}:${html.slice(0, 32)}`;
    const root = articleBodyRef.current;
    if (root?.textContent?.trim() && bodySyncedKeyRef.current !== syncKey) {
      bodySyncedKeyRef.current = syncKey;
      onArticleBodyReady();
    }

    return () => {
      bodyContentReadyRef.current = null;
    };
  }, [
    articleBodyRef,
    bodyContentReadyRef,
    cacheKey,
    html,
    onArticleBodyReady,
  ]);

  const applyDomHighlight = useCallback(
    (globalIndex: number) => {
      if (globalIndex < 0) {
        setActiveArticleListenSentence(-1, articleBodyRef.current);
        return;
      }
      const bodyIndex =
        globalIndex >= titleSentenceCount
          ? globalIndex - titleSentenceCount
          : -1;
      prevActiveRef.current = bodyIndex;
      const autoScroll = Date.now() >= suppressFollowScrollUntilRef.current;
      setActiveArticleListenSentence(bodyIndex, articleBodyRef.current, {
        autoScroll,
      });
    },
    [articleBodyRef, titleSentenceCount],
  );

  const highlightSentence = useCallback(
    (globalIndex: number) => {
      setListenProgressIdx((prev) =>
        prev === globalIndex ? prev : globalIndex,
      );
      applyDomHighlight(globalIndex);
    },
    [applyDomHighlight],
  );

  useEffect(() => {
    if (listenState !== "playing" && listenState !== "paused") return;

    const suppressFollowScroll = () => {
      suppressFollowScrollUntilRef.current = Date.now() + 15_000;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const scrollKeys = new Set([
        "ArrowUp",
        "ArrowDown",
        "PageUp",
        "PageDown",
        "Home",
        "End",
        " ",
      ]);
      if (scrollKeys.has(e.key)) suppressFollowScroll();
    };

    window.addEventListener("wheel", suppressFollowScroll, { passive: true });
    window.addEventListener("touchmove", suppressFollowScroll, { passive: true });
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("wheel", suppressFollowScroll);
      window.removeEventListener("touchmove", suppressFollowScroll);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [listenState]);

  useLayoutEffect(() => {
    tryInjectListenMarkers();
  }, [bodyContentGen, html, tryInjectListenMarkers]);

  useLayoutEffect(() => {
    if (listenProgressIdx < 0) return;
    if (listenState !== "playing" && listenState !== "paused") return;
    applyDomHighlight(listenProgressIdx);
  }, [
    applyDomHighlight,
    bodyContentGen,
    listenProgressIdx,
    listenState,
  ]);

  const revokeChunkUrls = useCallback(() => {
    for (const url of chunkUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    chunkUrlsRef.current = [];
  }, []);

  const stopGooglePlayback = useCallback(() => {
    googleSpeechRef.current?.stop();
    googleSpeechRef.current = null;
  }, []);

  const stopBrowserPlayback = useCallback(() => {
    browserSpeechRef.current?.stop();
    browserSpeechRef.current = null;
    browserSentenceIdxRef.current = 0;
  }, []);

  const stopAzurePlayback = useCallback(() => {
    azureSpeechRef.current?.stop();
    azureSpeechRef.current = null;
  }, []);

  const stopPlayback = useCallback(() => {
    cancelKokoroRequests();
    stopGooglePlayback();
    stopBrowserPlayback();
    stopAzurePlayback();
    stoppedRef.current = true;
    pausedRef.current = false;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    revokeChunkUrls();
    chunkDurationsRef.current = [];
    playingChunkRef.current = 0;
    prevActiveRef.current = -1;
    lastHighlightGlobalRef.current = -1;
    setScrubProgress(null);
    setListenProgressIdx(-1);
    setActiveArticleListenSentence(-1, articleBodyRef.current);
    setListenState("idle");
  }, [articleBodyRef, revokeChunkUrls, stopAzurePlayback, stopBrowserPlayback, stopGooglePlayback]);

  const disposeStream = useCallback(() => {
    streamRef.current?.abort();
    streamRef.current = null;
    streamKeyRef.current = "";
    revokeChunkUrls();
    setTtsProgress(null);
    setError(null);
  }, [revokeChunkUrls]);

  const estimateChunkDuration = useCallback(
    (chunkIndex: number): number => {
      const known = chunkDurationsRef.current[chunkIndex];
      if (known && known > 0) return known;
      return estimateSpeechDurationSec(chunkTexts[chunkIndex] ?? "");
    },
    [chunkTexts],
  );

  const bumpAudioDurations = useCallback(() => {
    setDurationRevision((n) => n + 1);
  }, []);

  const getOpenAiTotalDuration = useCallback((): number => {
    const stream = streamRef.current;
    const audio = audioRef.current;
    if (
      stream &&
      stream.totalChunks <= 1 &&
      audio &&
      Number.isFinite(audio.duration) &&
      audio.duration > 0
    ) {
      return audio.duration;
    }
    if (!stream) return estimateSpeechDurationSec(speechText);
    return Math.max(
      1,
      getOpenAiTimelineDuration(
        chunkTexts,
        chunkDurationsRef.current,
        estimateChunkDuration,
      ),
    );
  }, [chunkTexts, estimateChunkDuration, speechText]);

  const getOpenAiGlobalTime = useCallback((): number => {
    const audio = audioRef.current;
    if (!audio || listenState === "idle") return 0;
    const stream = streamRef.current;
    if (
      stream &&
      stream.totalChunks <= 1 &&
      Number.isFinite(audio.duration) &&
      audio.duration > 0
    ) {
      return audio.currentTime;
    }
    let t = audio.currentTime;
    for (let i = 0; i < playingChunkRef.current; i += 1) {
      t += chunkDurationsRef.current[i] ?? estimateChunkDuration(i);
    }
    return t;
  }, [estimateChunkDuration, listenState, openAiClock]);

  const getOpenAiBufferedSec = useCallback((): number => {
    const stream = streamRef.current;
    if (!stream) return 0;
    let loaded = 0;
    for (let i = 0; i < stream.totalChunks; i += 1) {
      const dur = chunkDurationsRef.current[i];
      if (!dur || dur <= 0) break;
      loaded += dur;
    }
    return loaded;
  }, [durationRevision]);

  const getOpenAiSentenceTimeline = useCallback(() => {
    const stream = streamRef.current;
    const total = getOpenAiTotalDuration();
    if (total <= 0) return [];
    if (stream && stream.totalChunks <= 1) {
      return buildArticleListenTimeline(allSentences, total);
    }
    return buildOpenAiGlobalSentenceTimeline(
      allSentences,
      chunkTexts,
      chunkDurationsRef.current,
      estimateChunkDuration,
    );
  }, [
    allSentences,
    chunkTexts,
    estimateChunkDuration,
    getOpenAiTotalDuration,
    durationRevision,
  ]);

  const syncOpenAiHighlight = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !allSentences.length) return;

    const stream = streamRef.current;
    let activeGlobal = -1;

    if (!stream || stream.totalChunks <= 1) {
      const dur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : getOpenAiTotalDuration();
      if (dur <= 0) return;
      const timeline = buildArticleListenTimeline(allSentences, dur);
      activeGlobal = findSentenceAtGlobalTime(audio.currentTime, timeline);
    } else {
      const chunkIdx = playingChunkRef.current;
      const ranges = mapTtsChunksToSentenceRanges(allSentences, chunkTexts);
      const range = ranges[chunkIdx];
      if (!range || range.end <= range.start) return;

      const chunkDur =
        (chunkDurationsRef.current[chunkIdx] ?? 0) > 0
          ? chunkDurationsRef.current[chunkIdx]!
          : Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : estimateChunkDuration(chunkIdx);
      if (chunkDur <= 0) return;

      const chunkSentences = allSentences.slice(range.start, range.end);
      const localTimeline = buildArticleListenTimeline(chunkSentences, chunkDur);
      const localIdx = findSentenceAtGlobalTime(audio.currentTime, localTimeline);
      if (localIdx >= 0) {
        activeGlobal = range.start + localIdx;
      }
    }

    if (activeGlobal >= 0 && activeGlobal !== lastHighlightGlobalRef.current) {
      lastHighlightGlobalRef.current = activeGlobal;
      highlightSentence(activeGlobal);
    }
  }, [
    allSentences,
    chunkTexts,
    estimateChunkDuration,
    getOpenAiTotalDuration,
    highlightSentence,
  ]);

  const playOpenAiChunk = useCallback(
    async (index: number, startAtSec = 0) => {
      const stream = streamRef.current;
      const audio = audioRef.current;
      if (!stream || !audio || stoppedRef.current || pausedRef.current) return;
      audio.playbackRate = playbackRate;

      if (stream.totalChunks <= 1) {
        const full = stream.getCachedFullUrl();
        if (full) {
          playingChunkRef.current = 0;
          audio.src = full;
          const seekAfterMeta = () => {
            if (startAtSec > 0 && Number.isFinite(audio.duration)) {
              audio.currentTime = Math.min(startAtSec, Math.max(0, audio.duration - 0.05));
            }
            syncOpenAiHighlight();
          };
          audio.addEventListener("loadedmetadata", seekAfterMeta, { once: true });
          try {
            if (pausedRef.current || stoppedRef.current) return;
            await audio.play();
          } catch (playErr) {
            if (stoppedRef.current || pausedRef.current) return;
            if (
              playErr instanceof DOMException &&
              (playErr.name === "AbortError" || playErr.name === "NotAllowedError")
            ) {
              return;
            }
            throw playErr;
          }
          if (pausedRef.current || stoppedRef.current) {
            audio.pause();
            if (pausedRef.current) setListenState("paused");
            return;
          }
          setListenState("playing");
          syncOpenAiHighlight();
          return;
        }
      }

      if (index >= stream.totalChunks) {
        stopPlayback();
        return;
      }

      playingChunkRef.current = index;
      const chunk0Ready =
        Boolean(stream.getCachedFullUrl()) ||
        Boolean(ttsProgress && ttsProgress.current > 0);
      if (index > 0 || !chunk0Ready) {
        setListenState("buffering");
      }

      try {
        const blob = await stream.waitForChunk(index);
        if (stoppedRef.current || pausedRef.current) return;

        const url = URL.createObjectURL(blob);
        chunkUrlsRef.current.push(url);
        audio.src = url;

        const applyStart = () => {
          if (startAtSec > 0 && Number.isFinite(audio.duration)) {
            audio.currentTime = Math.min(
              startAtSec,
              Math.max(0, audio.duration - 0.05),
            );
          }
          syncOpenAiHighlight();
        };
        audio.addEventListener("loadedmetadata", applyStart, { once: true });

        try {
          if (pausedRef.current || stoppedRef.current) return;
          await audio.play();
        } catch (playErr) {
          if (stoppedRef.current || pausedRef.current) return;
          if (
            playErr instanceof DOMException &&
            (playErr.name === "AbortError" || playErr.name === "NotAllowedError")
          ) {
            return;
          }
          throw playErr;
        }
        if (pausedRef.current || stoppedRef.current) {
          audio.pause();
          if (pausedRef.current) setListenState("paused");
          return;
        }
        setListenState("playing");
        const next = index + 1;
        if (next < stream.totalChunks) {
          void stream.waitForChunk(next).catch(() => {});
        }
      } catch (err) {
        if (stoppedRef.current || pausedRef.current) return;
        setError(
          err instanceof Error ? err.message : t("articleListenUnavailable"),
        );
        setListenState("idle");
      }
    },
    [stopPlayback, syncOpenAiHighlight, t, ttsProgress, playbackRate],
  );

  const ensureStream = useCallback(() => {
    if (!speechText.trim() || openAiReady === false) return null;
    const key = `${cacheKey}:${speechText.length}:${speechText.slice(0, 80)}`;
    if (streamRef.current && streamKeyRef.current === key) {
      return streamRef.current;
    }
    streamRef.current?.abort();
    revokeChunkUrls();
    streamKeyRef.current = key;
    stoppedRef.current = false;
    setError(null);
    setTtsProgress(null);
    const stream = startArticleTtsStream(key, speechText, (p) => {
      setTtsProgress(p);
    });
    streamRef.current = stream;
    return stream;
  }, [cacheKey, openAiReady, revokeChunkUrls, speechText]);

  const seekOpenAiToProgress = useCallback(
    (progress: number) => {
      if (!speechText.trim()) return;
      const stream = ensureStream();
      if (!stream) return;

      stoppedRef.current = false;
      pausedRef.current = false;
      setError(null);
      setScrubProgress(null);

      const total = getOpenAiTotalDuration();
      const targetTime = Math.max(0, Math.min(total, progress * total));

      const { chunkIndex, localTime } = globalTimeToChunkPosition(
        targetTime,
        allSentences,
        chunkTexts,
        chunkDurationsRef.current,
        estimateChunkDuration,
      );

      void playOpenAiChunk(chunkIndex, localTime);
    },
    [
      allSentences,
      chunkTexts,
      ensureStream,
      estimateChunkDuration,
      getOpenAiTotalDuration,
      playOpenAiChunk,
      speechText,
    ],
  );

  useEffect(() => {
    const stream = streamRef.current;
    const readyCount = ttsProgress?.current ?? 0;
    if (!stream || readyCount <= 0) return;

    const index = readyCount - 1;
    if ((chunkDurationsRef.current[index] ?? 0) > 0) return;

    let cancelled = false;
    void (async () => {
      try {
        const blob = await stream.waitForChunk(index);
        if (cancelled) return;
        const dur = await probeAudioBlobDuration(blob);
        if (dur > 0 && !cancelled) {
          chunkDurationsRef.current[index] = dur;
          bumpAudioDurations();
        }
      } catch {
        /* chunk may still be loading or failed */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [bumpAudioDurations, ttsProgress?.current]);

  // NOTE: avoid auto-prefetching TTS chunks (expensive). We only create the
  // stream and synthesize audio after the user presses Play.

  const startGooglePlayback = useCallback(
    (startIndex = 0) => {
      if (!allSentences.length || !articleGoogleSpeechSupported()) return;

      tryInjectListenMarkers();
      suppressFollowScrollUntilRef.current = Date.now() + 4_000;
      stopPlayback();
      stoppedRef.current = false;
      pausedRef.current = false;
      setError(null);
      setScrubProgress(null);

      const idx = Math.max(
        0,
        Math.min(startIndex, Math.max(0, allSentences.length - 1)),
      );
      browserSentenceIdxRef.current = idx;
      setListenProgressIdx(idx);
      requestAnimationFrame(() => {
        tryInjectListenMarkers();
        applyDomHighlight(idx);
      });

      googleSpeechRef.current = startArticleGoogleSpeech(allSentences, {
        startIndex: idx,
        rate: playbackRate,
        lang: "en",
        onSentenceIndex: (index) => {
          if (index >= 0) {
            browserSentenceIdxRef.current = index;
            setBrowserProgressIdx(index);
            setListenProgressIdx(index);
            applyDomHighlight(index);
          }
        },
        onState: (state) => {
          if (state === "playing") setListenState("playing");
          else if (state === "paused") setListenState("paused");
          else {
            setListenProgressIdx(-1);
            setActiveArticleListenSentence(-1, articleBodyRef.current);
            setListenState("idle");
          }
        },
      });
    },
    [allSentences, applyDomHighlight, articleBodyRef, highlightSentence, playbackRate, stopPlayback, tryInjectListenMarkers],
  );

  const startBrowserPlayback = useCallback(
    (startIndex = 0) => {
      if (!allSentences.length || !articleBrowserSpeechSupported()) return;

      tryInjectListenMarkers();
      suppressFollowScrollUntilRef.current = Date.now() + 4_000;
      stopPlayback();
      stoppedRef.current = false;
      pausedRef.current = false;
      setError(null);
      setScrubProgress(null);

      const idx = Math.max(
        0,
        Math.min(startIndex, Math.max(0, allSentences.length - 1)),
      );
      browserSentenceIdxRef.current = idx;
      setListenProgressIdx(idx);
      requestAnimationFrame(() => {
        tryInjectListenMarkers();
        applyDomHighlight(idx);
      });

      browserSpeechRef.current = startArticleBrowserSpeech(allSentences, {
        startIndex: idx,
        rate: playbackRate,
        onSentenceIndex: (index) => {
          if (index >= 0) {
            browserSentenceIdxRef.current = index;
            setBrowserProgressIdx(index);
            setListenProgressIdx(index);
            applyDomHighlight(index);
          }
        },
        onState: (state) => {
          if (state === "playing") setListenState("playing");
          else if (state === "paused") setListenState("paused");
          else {
            setListenProgressIdx(-1);
            setActiveArticleListenSentence(-1, articleBodyRef.current);
            setListenState("idle");
          }
        },
      });
    },
    [allSentences, applyDomHighlight, articleBodyRef, highlightSentence, playbackRate, stopPlayback, tryInjectListenMarkers],
  );

  const startAzurePlayback = useCallback(
    (startIndex = 0) => {
      if (!allSentences.length) return;
      if (!articleAzureSpeechSupported()) return;

      tryInjectListenMarkers();
      suppressFollowScrollUntilRef.current = Date.now() + 4_000;
      stopPlayback();
      stoppedRef.current = false;
      pausedRef.current = false;
      setError(null);
      setScrubProgress(null);

      const idx = Math.max(
        0,
        Math.min(startIndex, Math.max(0, allSentences.length - 1)),
      );
      browserSentenceIdxRef.current = idx;
      setListenProgressIdx(idx);
      // Set highlight immediately (synchronous) so it's visible during the initial fetch
      applyDomHighlight(idx);
      requestAnimationFrame(() => {
        tryInjectListenMarkers();
        applyDomHighlight(idx);
      });

      // Kokoro comes from the program running on the Mac (lib/kokoro-tts-client).
      // When it is not reachable (phones, server off) read with the free Google voice.
      const kokoroNow = useKokoroPlayback && kokoroTtsReady();
      const googleOnly = useKokoroPlayback && !kokoroNow;
      const withTimeout = (p: Promise<string>, ms: number) =>
        Promise.race([p, new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("tts_slow")), ms))]);
      // A sentence the Mac server could not make (e.g. it was just stopped) uses Google.
      const kokoroFetch = (text: string, voice: string) =>
        fetchKokoroTtsUrl(text, voice).catch((e: unknown) => {
          // Cancelled on purpose (stop / skip): no fallback.
          if (e instanceof DOMException && e.name === "AbortError") throw e;
          return fetchGoogleSentenceTtsUrl(text);
        });
      // A failed Microsoft sentence falls back to Google instead of going silent.
      const azureOrGoogle = (text: string, voice: string) =>
        withTimeout(fetchAzureTtsUrl(text, voice), 6_000).catch(() => fetchGoogleSentenceTtsUrl(text));
      azureSpeechRef.current = startArticleAzureSpeech(allSentences, {
        startIndex: idx,
        rate: playbackRate,
        voice: kokoroNow ? ttsPrefs.kokoroVoice : ttsPrefs.azureVoice,
        ...(kokoroNow
          ? { fetchUrl: kokoroFetch, isCached: kokoroTtsCached, prefetchCount: 5 }
          : googleOnly
            ? { fetchUrl: (text: string) => fetchGoogleSentenceTtsUrl(text), isCached: (text: string) => googleSentenceTtsCached(text), prefetchCount: 4 }
            : { fetchUrl: azureOrGoogle }),
        onSentenceIndex: (index) => {
          if (index >= 0) {
            browserSentenceIdxRef.current = index;
            setBrowserProgressIdx(index);
            setListenProgressIdx(index);
            applyDomHighlight(index);
          }
        },
        onState: (state) => {
          if (state === "playing") setListenState("playing");
          else if (state === "paused") setListenState("paused");
          else if (state === "buffering") setListenState("buffering");
          else {
            setListenProgressIdx(-1);
            setActiveArticleListenSentence(-1, articleBodyRef.current);
            setListenState("idle");
          }
        },
      });
    },
    [allSentences, applyDomHighlight, articleBodyRef, playbackRate, stopPlayback, tryInjectListenMarkers, ttsPrefs.azureVoice, ttsPrefs.kokoroVoice, useKokoroPlayback],
  );

  const startOpenAiPlayback = useCallback(() => {
    if (!speechText.trim() || openAiReady === false) return;

    tryInjectListenMarkers();
    suppressFollowScrollUntilRef.current = Date.now() + 4_000;

    const streamKey = `${cacheKey}:${speechText.length}:${speechText.slice(0, 80)}`;
    const reuseStream = Boolean(
      streamRef.current && streamKeyRef.current === streamKey,
    );

    stoppedRef.current = false;
    pausedRef.current = false;
    setError(null);

    const audio = audioRef.current;
    if (audio) audio.pause();

    if (reuseStream) {
      playingChunkRef.current = 0;
    } else {
      if (audio) {
        audio.removeAttribute("src");
        audio.load();
      }
      revokeChunkUrls();
      chunkDurationsRef.current = [];
      playingChunkRef.current = 0;
      prevActiveRef.current = -1;
      lastHighlightGlobalRef.current = -1;
      setScrubProgress(null);
      setListenProgressIdx(-1);
      setActiveArticleListenSentence(-1, articleBodyRef.current);
      disposeStream();
    }

    ensureStream();
    void playOpenAiChunk(0);
  }, [
    articleBodyRef,
    cacheKey,
    disposeStream,
    ensureStream,
    openAiReady,
    playOpenAiChunk,
    revokeChunkUrls,
    speechText,
    tryInjectListenMarkers,
  ]);

  const startPlayback = useCallback(() => {
    if (useAzurePlayback) {
      startAzurePlayback(browserSentenceIdxRef.current);
      return;
    }
    if (useGooglePlayback) {
      startGooglePlayback(browserSentenceIdxRef.current);
      return;
    }
    if (useLocalSpeechPlayback) {
      startBrowserPlayback(browserSentenceIdxRef.current);
      return;
    }
    startOpenAiPlayback();
  }, [
    startAzurePlayback,
    startBrowserPlayback,
    startGooglePlayback,
    startOpenAiPlayback,
    useAzurePlayback,
    useBrowserPlayback,
    useGooglePlayback,
  ]);

  const playbackRateRef = useRef(playbackRate);
  const rateChangedWhilePausedRef = useRef(false);
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.playbackRate = playbackRate;

    const prev = playbackRateRef.current;
    playbackRateRef.current = playbackRate;
    if (prev === playbackRate) return;

    // Paused: speech engines read the rate at start, so resume restarts
    // the current sentence at the new speed.
    if (useLocalSpeechPlayback && listenState === "paused") {
      rateChangedWhilePausedRef.current = true;
      return;
    }
    if (
      useLocalSpeechPlayback &&
      listenState === "playing" &&
      browserSentenceIdxRef.current >= 0
    ) {
      if (useAzurePlayback) {
        startAzurePlayback(browserSentenceIdxRef.current);
      } else if (useGooglePlayback) {
        startGooglePlayback(browserSentenceIdxRef.current);
      } else {
        startBrowserPlayback(browserSentenceIdxRef.current);
      }
    }
  }, [
    listenState,
    playbackRate,
    startAzurePlayback,
    startBrowserPlayback,
    startGooglePlayback,
    useAzurePlayback,
    useBrowserPlayback,
    useGooglePlayback,
    useLocalSpeechPlayback,
  ]);

  const onAudioEnded = useCallback(() => {
    if (pausedRef.current || stoppedRef.current) return;
    const audio = audioRef.current;
    const stream = streamRef.current;
    if (!audio || !stream || stoppedRef.current) return;

    const idx = playingChunkRef.current;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      chunkDurationsRef.current[idx] = audio.duration;
    }

    const next = idx + 1;
    if (next < stream.totalChunks) {
      void playOpenAiChunk(next);
      return;
    }
    stopPlayback();
  }, [playOpenAiChunk, stopPlayback]);

  const onAudioTimeUpdate = useCallback(() => {
    setOpenAiClock((n) => n + 1);
    syncOpenAiHighlight();
  }, [syncOpenAiHighlight]);

  const onAudioLoadedMetadata = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const idx = playingChunkRef.current;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      chunkDurationsRef.current[idx] = audio.duration;
      bumpAudioDurations();
    }
    syncOpenAiHighlight();
  }, [bumpAudioDurations, syncOpenAiHighlight]);

  useEffect(() => {
    return () => {
      stopPlayback();
      disposeStream();
    };
  }, [disposeStream, stopPlayback]);

  useEffect(() => {
    stopPlayback();
    disposeStream();
    injectedKeyRef.current = "";
    bodySyncedKeyRef.current = "";
  }, [cacheKey, disposeStream, stopPlayback]);

  const speechKey = `${speechText.length}:${speechText.slice(0, 80)}`;
  const prevSpeechKeyRef = useRef("");
  useEffect(() => {
    if (prevSpeechKeyRef.current && prevSpeechKeyRef.current !== speechKey) {
      stopPlayback();
      disposeStream();
    }
    prevSpeechKeyRef.current = speechKey;
  }, [disposeStream, speechKey, stopPlayback]);

  useEffect(() => {
    const voiceKey = (p: Partial<TtsVoicePrefs> | null | undefined) => {
      if (!p) return "";
      const { playbackRate: _rate, ...rest } = p;
      void _rate;
      return JSON.stringify(rest, Object.keys(rest).sort());
    };
    let lastVoiceKey = voiceKey(readTtsVoicePrefs());
    const onVoiceChange = (e: Event) => {
      const detail = (e as CustomEvent<Partial<TtsVoicePrefs>>).detail;
      // The event carries the full prefs: a speed-only change keeps playing
      // from where it is (the playbackRate effect handles it).
      const key = voiceKey(detail);
      if (detail && key === lastVoiceKey) return;
      lastVoiceKey = key;
      // Keep the place: the new voice carries on from the current sentence
      // (and keeps playing if it was playing).
      const idx =
        listenProgressIdxRef.current >= 0
          ? listenProgressIdxRef.current
          : browserSentenceIdxRef.current;
      const wasPlaying =
        listenStateRef.current === "playing" || listenStateRef.current === "buffering";
      stopPlayback();
      disposeStream();
      browserSentenceIdxRef.current = Math.max(0, idx);
      if (wasPlaying) {
        resumeAfterVoiceChangeRef.current = true;
        setVoiceChangeTick((n) => n + 1);
      }
    };
    window.addEventListener(TTS_VOICE_CHANGE_EVENT, onVoiceChange);
    return () => window.removeEventListener(TTS_VOICE_CHANGE_EVENT, onVoiceChange);
  }, [disposeStream, stopPlayback]);

  // Restart with the new voice once the new prefs have rendered.
  useEffect(() => {
    if (!resumeAfterVoiceChangeRef.current) return;
    resumeAfterVoiceChangeRef.current = false;
    startPlayback();
  }, [voiceChangeTick, startPlayback]);

  const handleScrubChange = useCallback((progress: number) => {
    setScrubProgress(progress);
  }, []);

  const pausePlayback = useCallback(() => {
    pausedRef.current = true;
    if (useAzurePlayback) {
      azureSpeechRef.current?.pause();
      setListenState("paused");
      return;
    }
    if (useGooglePlayback) {
      googleSpeechRef.current?.pause();
      setListenState("paused");
      return;
    }
    if (useLocalSpeechPlayback) {
      browserSpeechRef.current?.pause();
      setListenState("paused");
      return;
    }
    audioRef.current?.pause();
    setListenState("paused");
  }, [useAzurePlayback, useBrowserPlayback, useGooglePlayback]);

  const resumePlayback = useCallback(() => {
    pausedRef.current = false;
    if (useLocalSpeechPlayback && rateChangedWhilePausedRef.current) {
      rateChangedWhilePausedRef.current = false;
      startPlayback();
      return;
    }
    if (useAzurePlayback) {
      azureSpeechRef.current?.resume();
      setListenState("playing");
      return;
    }
    if (useGooglePlayback) {
      googleSpeechRef.current?.resume();
      setListenState("playing");
      return;
    }
    if (useLocalSpeechPlayback) {
      browserSpeechRef.current?.resume();
      setListenState("playing");
      return;
    }
    const audio = audioRef.current;
    if (audio?.src && audio.paused && !audio.ended) {
      void audio.play().catch(() => {});
      setListenState("playing");
    } else if (streamRef.current) {
      void playOpenAiChunk(playingChunkRef.current, audio?.currentTime ?? 0);
    } else {
      setListenState("playing");
    }
  }, [playOpenAiChunk, startPlayback, useAzurePlayback, useBrowserPlayback, useGooglePlayback, useLocalSpeechPlayback]);

  const timeFromSentenceIndex = useCallback(
    (idx: number) => {
      let acc = 0;
      for (let i = 0; i < idx && i < sentenceDurations.length; i += 1) {
        acc += sentenceDurations[i] ?? 1;
      }
      return acc;
    },
    [sentenceDurations],
  );

  const transportDuration = useLocalSpeechPlayback
    ? sentenceDurations.reduce((sum, d) => sum + d, 0)
    : getOpenAiTotalDuration();

  const currentSentenceIndex = useCallback((): number => {
    if (scrubProgress != null) {
      const timeline = getOpenAiSentenceTimeline();
      const idx = findSentenceAtGlobalTime(
        scrubProgress * transportDuration,
        timeline,
      );
      return idx >= 0 ? idx : 0;
    }
    if (listenProgressIdx >= 0) return listenProgressIdx;
    const timeline = getOpenAiSentenceTimeline();
    const idx = findSentenceAtGlobalTime(getOpenAiGlobalTime(), timeline);
    return idx >= 0 ? idx : 0;
  }, [
    getOpenAiGlobalTime,
    getOpenAiSentenceTimeline,
    listenProgressIdx,
    scrubProgress,
    transportDuration,
  ]);

  const jumpToSentence = useCallback(
    (index: number) => {
      if (!allSentences.length) return;
      suppressFollowScrollUntilRef.current = 0;
      const idx = Math.max(0, Math.min(allSentences.length - 1, index));
      tryInjectListenMarkers();
      setScrubProgress(null);
      if (useLocalSpeechPlayback) {
        if (useAzurePlayback) startAzurePlayback(idx);
        else if (useGooglePlayback) startGooglePlayback(idx);
        else startBrowserPlayback(idx);
        return;
      }
      const timeline = getOpenAiSentenceTimeline();
      const startTime = timeline[idx]?.startTime ?? timeFromSentenceIndex(idx);
      seekOpenAiToProgress(startTime / Math.max(transportDuration, 1));
    },
    [
      allSentences,
      getOpenAiSentenceTimeline,
      seekOpenAiToProgress,
      startAzurePlayback,
      startBrowserPlayback,
      startGooglePlayback,
      timeFromSentenceIndex,
      transportDuration,
      tryInjectListenMarkers,
      useAzurePlayback,
      useGooglePlayback,
      useLocalSpeechPlayback,
    ],
  );

  const activeSentenceIdx = currentSentenceIndex();
  const canStepSentences = allSentences.length > 1 && listenState !== "buffering";

  // Space = play/pause, ArrowLeft/ArrowRight = previous/next sentence (rewind/fast-forward).
  useEffect(() => {
    if (playbackEngine === "off" || !html) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        if (listenState === "playing" || listenState === "buffering") {
          pausePlayback();
        } else if (listenState === "paused") {
          resumePlayback();
        } else {
          startPlayback();
        }
        return;
      }

      if (e.key === "ArrowLeft" && canStepSentences && activeSentenceIdx > 0) {
        e.preventDefault();
        jumpToSentence(activeSentenceIdx - 1);
        return;
      }

      if (
        e.key === "ArrowRight" &&
        canStepSentences &&
        activeSentenceIdx < allSentences.length - 1
      ) {
        e.preventDefault();
        jumpToSentence(activeSentenceIdx + 1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeSentenceIdx,
    allSentences.length,
    canStepSentences,
    html,
    jumpToSentence,
    listenState,
    pausePlayback,
    playbackEngine,
    resumePlayback,
    startPlayback,
  ]);

  if (
    playbackEngine === "off" ||
    (!articleGoogleSpeechSupported() &&
      !articleBrowserSpeechSupported() &&
      !articleAzureSpeechSupported() &&
      openAiReady === false)
  ) {
    return null;
  }
  if (!html) return null;
  if (!listenPlan && !error) return null;

  const playLabel =
    listenState === "paused"
      ? t("articleListenResume")
      : listenState === "buffering"
        ? t("articleListenBuffering")
        : listenState === "playing"
          ? t("articleListenPause")
          : t("articleListenPlay");

  const canSeek = Boolean(allSentences.length || speechText.trim());

  const previewTextAtProgress = (progress: number) => {
    if (!allSentences.length) return null;
    const duration = getOpenAiTotalDuration();
    const time = progress * duration;
    const timeline = getOpenAiSentenceTimeline();
    const idx = findSentenceAtGlobalTime(time, timeline);
    return idx >= 0 ? (allSentences[idx] ?? null) : null;
  };

  const browserElapsedSec = (() => {
    void browserProgressIdx;
    const idx = browserSentenceIdxRef.current;
    let t = 0;
    for (let i = 0; i < idx && i < sentenceDurations.length; i += 1) {
      t += sentenceDurations[i] ?? 1;
    }
    // Real audio runs longer/shorter than the estimate: never step past the
    // current sentence, so the clock does not jump back on the next one.
    const cur = sentenceDurations[idx] ?? 0;
    return t + (cur > 0 ? Math.min(browserSubTime, cur * 0.98) : browserSubTime);
  })();

  const openAiElapsedSec = getOpenAiGlobalTime();
  const openAiBufferedProgress = Math.min(
    1,
    getOpenAiBufferedSec() / Math.max(transportDuration, 1),
  );

  const liveProgress = useLocalSpeechPlayback
    ? Math.min(
        1,
        browserElapsedSec / Math.max(transportDuration, 1),
      )
    : Math.min(
        1,
        openAiElapsedSec / Math.max(transportDuration, 1),
      );

  const displayProgress = scrubProgress ?? liveProgress;
  const elapsedSec =
    scrubProgress != null
      ? scrubProgress * transportDuration
      : useLocalSpeechPlayback
        ? browserElapsedSec
        : openAiElapsedSec;

  const seekBarProgress = displayProgress;
  const seekBarBuffered =
    !useLocalSpeechPlayback &&
    listenState !== "idle" &&
    openAiBufferedProgress > liveProgress + 0.002
      ? openAiBufferedProgress
      : null;
  const chunk0Ready = Boolean(ttsProgress && ttsProgress.current > 0);

  const transportHint = (() => {
    if (listenState !== "idle") return null;
    if (useLocalSpeechPlayback) return null;
    if (ttsProgress && ttsProgress.current < ttsProgress.total) {
      return t("articleListenProgress")
        .replace("{current}", String(ttsProgress.current))
        .replace("{total}", String(ttsProgress.total));
    }
    if (chunk0Ready) return null;
    return t("articleListenGenerating");
  })();

  const handleScrubEnd = (progress: number) => {
    suppressFollowScrollUntilRef.current = 0;
    setScrubProgress(null);
    tryInjectListenMarkers();
    if (!allSentences.length) return;
    if (useLocalSpeechPlayback) {
      const time = progress * transportDuration;
      const timeline = buildArticleListenTimeline(allSentences, transportDuration);
      const idx = findSentenceAtGlobalTime(time, timeline);
      if (idx >= 0) {
        lastHighlightGlobalRef.current = idx;
        highlightSentence(idx);
        if (useAzurePlayback) startAzurePlayback(idx);
        else if (useGooglePlayback) startGooglePlayback(idx);
        else startBrowserPlayback(idx);
      }
      return;
    }
    const time = progress * transportDuration;
    const idx = findSentenceAtGlobalTime(time, getOpenAiSentenceTimeline());
    if (idx >= 0) {
      lastHighlightGlobalRef.current = idx;
      highlightSentence(idx);
    }
    seekOpenAiToProgress(progress);
  };

  return (
    <div
      className={
        compact
          ? "article-listen-player mb-3 rounded-xl border border-zinc-200 bg-white text-zinc-800 shadow-sm"
          : "article-listen-player mb-6 rounded-xl border border-zinc-200 bg-white text-zinc-800 shadow-sm"
      }
    >
      {error ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-zinc-200 bg-red-50/80 px-3 py-2.5 dark:border-zinc-800 dark:bg-red-950/30">
          <p className="min-w-0 flex-1 truncate text-xs text-red-700 dark:text-red-400">{error}</p>
          <button
            type="button"
            className="shrink-0 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-500"
            onClick={startPlayback}
          >
            {t("articleListenRetry")}
          </button>
        </div>
      ) : null}

      {!error ? (
        <div className="article-listen-controls border-t border-zinc-200 bg-gradient-to-b from-zinc-50 to-white">
          <audio
            ref={audioRef}
            className="sr-only hidden"
            onLoadedMetadata={onAudioLoadedMetadata}
            onDurationChange={onAudioLoadedMetadata}
            onTimeUpdate={onAudioTimeUpdate}
            onSeeking={syncOpenAiHighlight}
            onPlay={() => {
              if (!pausedRef.current && !stoppedRef.current) {
                setListenState("playing");
              }
            }}
            onPause={() => {
              if (!stoppedRef.current && pausedRef.current) {
                setListenState("paused");
              }
            }}
            onEnded={onAudioEnded}
            onWaiting={() => {
              if (!pausedRef.current) setListenState("buffering");
            }}
            onPlaying={() => {
              if (!pausedRef.current && !stoppedRef.current) {
                setListenState("playing");
              }
            }}
          >
            <track kind="captions" />
          </audio>

          <div className="article-listen-toolbar-row">
            <div className="article-listen-transport-cluster">
              <button
                type="button"
                className="article-listen-ctrl-btn"
                aria-label={t("articleListenPrevious")}
                disabled={!canStepSentences || activeSentenceIdx <= 0}
                onClick={() => jumpToSentence(activeSentenceIdx - 1)}
              >
                <SkipBack className="h-4 w-4" aria-hidden />
              </button>

              {listenState === "playing" || listenState === "buffering" ? (
                <button
                  type="button"
                  className="article-listen-ctrl-btn"
                  aria-label={t("articleListenPause")}
                  onClick={pausePlayback}
                >
                  <Pause className="h-5 w-5" aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  className="article-listen-ctrl-btn"
                  aria-label={playLabel}
                  onClick={() => {
                    if (listenState === "paused") {
                      resumePlayback();
                    } else {
                      startPlayback();
                    }
                  }}
                >
                  <Play className="h-5 w-5" aria-hidden />
                </button>
              )}

              <button
                type="button"
                className="article-listen-ctrl-btn"
                aria-label={t("articleListenNext")}
                disabled={
                  !canStepSentences ||
                  activeSentenceIdx >= allSentences.length - 1
                }
                onClick={() => jumpToSentence(activeSentenceIdx + 1)}
              >
                <SkipForward className="h-4 w-4" aria-hidden />
              </button>

              <div className="article-listen-volume hidden sm:flex">
                <Volume2 className="h-4 w-4 shrink-0" aria-hidden />
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(volume * 100)}
                  aria-label="Volume"
                  className="article-listen-range article-listen-range--volume"
                  onChange={(e) => {
                    const v = Number(e.target.value) / 100;
                    if (Number.isFinite(v)) setVolume(Math.max(0, Math.min(1, v)));
                  }}
                />
              </div>
            </div>

            <span className="article-listen-time tabular-nums">
              {formatMediaTime(elapsedSec)}
            </span>
            <ArticleListenSeekBar
              progress={seekBarProgress}
              bufferedProgress={seekBarBuffered}
              durationSec={transportDuration}
              disabled={
                !canSeek ||
                listenState === "buffering" ||
                Boolean(
                  listenState === "idle" &&
                    !useLocalSpeechPlayback &&
                    ttsProgress &&
                    ttsProgress.current < 1,
                )
              }
              seekLabel={t("articleListenSeek")}
              getPreviewText={previewTextAtProgress}
              onScrubStart={() => setScrubProgress(seekBarProgress)}
              onScrubChange={handleScrubChange}
              onScrubEnd={handleScrubEnd}
            />
            <span className="article-listen-time tabular-nums">
              {formatMediaTime(transportDuration)}
            </span>

            {/* Phones: speed + voice drop to their own row instead of overflowing. */}
            <span className="article-listen-row-break" aria-hidden />

            <ArticleListenSpeedSelect
              compact
              className="article-listen-speed shrink-0 [&_select]:border-zinc-200 [&_select]:bg-white [&_select]:text-zinc-700"
            />

            <TtsVoiceSelect
              compact
              openAiOnly={false}
              openAiAvailable={openAiReady === true}
              className="article-listen-voice shrink-0 [&_select]:border-zinc-200 [&_select]:bg-white [&_select]:text-zinc-700"
            />
          </div>

          {transportHint ? (
            <p
              className={`article-listen-hint${
                ttsProgress && ttsProgress.current < (ttsProgress.total ?? 1)
                  ? " article-listen-hint--active"
                  : ""
              }`}
            >
              {transportHint}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

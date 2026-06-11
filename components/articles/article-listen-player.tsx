"use client";

import { Pause, Play, SkipBack, SkipForward, Volume2 } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useI18n } from "@/components/i18n-provider";
import { TtsVoiceSelect } from "@/components/tts/tts-voice-select";
import { ArticleListenSeekBar } from "@/components/articles/article-listen-seek-bar";
import { useTtsVoicePreference } from "@/hooks/use-tts-voice-preference";
import {
  buildArticleListenPlan,
  countArticleListenMarkers,
  resolveArticleListenPlan,
  injectArticleListenMarkers,
  setActiveArticleListenSentence,
} from "@/lib/article-listen-dom";
import { buildArticleListenTimeline, chunkTextForTts } from "@/lib/article-tts-text";
import {
  buildOpenAiGlobalSentenceTimeline,
  findSentenceAtGlobalTime,
  getOpenAiTimelineDuration,
  globalTimeToChunkPosition,
  probeAudioBlobDuration,
} from "@/lib/article-openai-audio-timeline";
import {
  articleBrowserSpeechSupported,
  startArticleBrowserSpeech,
  type ArticleBrowserSpeechHandle,
} from "@/lib/article-browser-speech";
import {
  articleTtsAvailable,
  startArticleTtsStream,
  type ArticleTtsProgress,
  type ArticleTtsStream,
} from "@/lib/article-tts-client";
import { mapAudioTimeToArticleTimeline } from "@/lib/engoo-article-audio-sync";
import {
  resolveTtsEngineForPlayback,
  TTS_VOICE_CHANGE_EVENT,
} from "@/lib/tts-voice-preference";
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
  const [error, setError] = useState<string | null>(null);

  const speechRef = useRef<ArticleBrowserSpeechHandle | null>(null);
  const streamRef = useRef<ArticleTtsStream | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const chunkUrlsRef = useRef<string[]>([]);
  const chunkDurationsRef = useRef<number[]>([]);
  const playingChunkRef = useRef(0);
  const stoppedRef = useRef(false);
  const pausedRef = useRef(false);
  const prevActiveRef = useRef(-1);
  const streamKeyRef = useRef("");
  const speechGenRef = useRef(0);
  const [scrubProgress, setScrubProgress] = useState<number | null>(null);
  const [openAiClock, setOpenAiClock] = useState(0);
  const [durationRevision, setDurationRevision] = useState(0);
  const [volume, setVolume] = useState(1);
  const [ttsProgress, setTtsProgress] = useState<ArticleTtsProgress | null>(
    null,
  );
  const [bodyContentGen, setBodyContentGen] = useState(0);

  const listenPlan = useMemo(() => {
    void planReady;
    void bodyContentGen;
    return resolveArticleListenPlan(articleBodyRef.current, title, html);
  }, [title, html, articleBodyRef, planReady, bodyContentGen]);

  const speechText = listenPlan?.speechText ?? "";
  const allSentences = listenPlan?.allSentences ?? [];
  const titleSentenceCount = listenPlan?.titleSentences.length ?? 0;
  const chunkTexts = useMemo(() => chunkTextForTts(speechText), [speechText]);
  const sentenceDurations = useMemo(
    () => allSentences.map((s) => estimateSpeechDurationSec(s)),
    [allSentences],
  );
  const browserTotalDuration = Math.max(
    1,
    sentenceDurations.reduce((a, b) => a + b, 0),
  );
  const [browserElapsedSec, setBrowserElapsedSec] = useState(0);
  const browserSentenceAnchorRef = useRef({
    idx: -1,
    atMs: 0,
    baseSec: 0,
  });
  const suppressFollowScrollUntilRef = useRef(0);

  const sumSentenceDurationsBefore = useCallback(
    (idx: number) => {
      let t = 0;
      for (let i = 0; i < idx && i < sentenceDurations.length; i += 1) {
        t += sentenceDurations[i] ?? 1;
      }
      return t;
    },
    [sentenceDurations],
  );

  const playbackEngine = resolveTtsEngineForPlayback(
    openAiReady === true,
    ttsPrefs.engine,
  );
  const useOpenAi =
    playbackEngine === "openai" && Boolean(speechText.trim());

  const articleBodyReady =
    !html.trim() || (listenPlan?.bodySentences.length ?? 0) > 0;

  const shouldPrefetchOpenAi =
    articleBodyReady &&
    Boolean(speechText.trim()) &&
    openAiReady !== false &&
    (ttsPrefs.engine === "openai" ||
      (ttsPrefs.engine === "auto" && openAiReady === true));

  const injectedKeyRef = useRef("");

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
    void articleTtsAvailable().then(setOpenAiReady);
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = volume;
  }, [volume]);

  useEffect(() => {
    if (!bodyContentReadyRef) return;
    bodyContentReadyRef.current = onArticleBodyReady;
    return () => {
      bodyContentReadyRef.current = null;
    };
  }, [bodyContentReadyRef, onArticleBodyReady]);

  const highlightSentence = useCallback(
    (globalIndex: number) => {
      setListenProgressIdx((prev) =>
        prev === globalIndex ? prev : globalIndex,
      );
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

  useEffect(() => {
    const root = articleBodyRef.current;
    const before = countArticleListenMarkers(root);
    tryInjectListenMarkers();
    const after = countArticleListenMarkers(root);
    if (after > before && listenProgressIdx >= 0) {
      highlightSentence(listenProgressIdx);
    }
  }, [
    articleBodyRef,
    bodyContentGen,
    highlightSentence,
    html,
    listenProgressIdx,
    tryInjectListenMarkers,
  ]);

  const revokeChunkUrls = useCallback(() => {
    for (const url of chunkUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    chunkUrlsRef.current = [];
  }, []);

  const stopPlayback = useCallback(() => {
    stoppedRef.current = true;
    pausedRef.current = false;
    speechGenRef.current += 1;
    const handle = speechRef.current;
    speechRef.current = null;
    handle?.stop();
    if (articleBrowserSpeechSupported()) {
      window.speechSynthesis.cancel();
    }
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
    setScrubProgress(null);
    setListenProgressIdx(-1);
    setBrowserElapsedSec(0);
    setActiveArticleListenSentence(-1, articleBodyRef.current);
    setListenState("idle");
  }, [articleBodyRef, revokeChunkUrls]);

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

    const totalDuration = getOpenAiTotalDuration();
    if (totalDuration <= 0) return;

    const globalTime = getOpenAiGlobalTime();
    const timeline = getOpenAiSentenceTimeline();
    const timelineEnd = timeline[timeline.length - 1]?.endTime ?? totalDuration;
    const mappedTime = mapAudioTimeToArticleTimeline(
      globalTime,
      totalDuration,
      timelineEnd,
    );
    const activeGlobal = findSentenceAtGlobalTime(mappedTime, timeline);
    if (activeGlobal >= 0) {
      highlightSentence(activeGlobal);
    }
  }, [
    allSentences.length,
    getOpenAiGlobalTime,
    getOpenAiSentenceTimeline,
    getOpenAiTotalDuration,
    highlightSentence,
  ]);

  const playOpenAiChunk = useCallback(
    async (index: number, startAtSec = 0) => {
      const stream = streamRef.current;
      const audio = audioRef.current;
      if (!stream || !audio || stoppedRef.current || pausedRef.current) return;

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
    [stopPlayback, syncOpenAiHighlight, t, ttsProgress],
  );

  const ensureStream = useCallback(() => {
    if (!useOpenAi || !speechText.trim()) return null;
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
  }, [cacheKey, revokeChunkUrls, speechText, useOpenAi]);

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

  useEffect(() => {
    if (!shouldPrefetchOpenAi || !speechText.trim()) return;
    const stream = ensureStream();
    if (stream) {
      void stream.waitForChunk(0).catch(() => {});
    }
    return () => disposeStream();
  }, [disposeStream, ensureStream, shouldPrefetchOpenAi, speechText]);

  const startOpenAiPlayback = useCallback(() => {
    if (!speechText.trim()) return;
    stopPlayback();
    disposeStream();
    stoppedRef.current = false;
    pausedRef.current = false;
    setError(null);
    ensureStream();
    void playOpenAiChunk(0);
  }, [disposeStream, ensureStream, playOpenAiChunk, speechText, stopPlayback]);

  const launchBrowserSpeech = useCallback(
    (startIndex = 0) => {
      if (!allSentences.length) return;
      tryInjectListenMarkers();
      speechGenRef.current += 1;
      const gen = speechGenRef.current;
      const handle = speechRef.current;
      speechRef.current = null;
      handle?.stop();
      if (articleBrowserSpeechSupported()) {
        window.speechSynthesis.cancel();
      }
      stoppedRef.current = false;
      pausedRef.current = false;
      setError(null);
      setScrubProgress(null);
      setListenState("playing");
      const next = startArticleBrowserSpeech(allSentences, {
        startIndex,
        onSentenceIndex: highlightSentence,
        onState: (state) => {
          if (gen !== speechGenRef.current) return;
          setListenState(state === "playing" ? "playing" : state);
          if (state === "idle") {
            speechRef.current = null;
            setScrubProgress(null);
          }
        },
      });
      speechRef.current = next;
    },
    [allSentences, highlightSentence, tryInjectListenMarkers],
  );

  const startBrowserSpeech = useCallback(() => {
    launchBrowserSpeech(0);
  }, [launchBrowserSpeech]);

  const startPlayback = useCallback(() => {
    if (useOpenAi) startOpenAiPlayback();
    else startBrowserSpeech();
  }, [startBrowserSpeech, startOpenAiPlayback, useOpenAi]);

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
    const onVoiceChange = () => {
      stopPlayback();
      disposeStream();
    };
    window.addEventListener(TTS_VOICE_CHANGE_EVENT, onVoiceChange);
    return () => window.removeEventListener(TTS_VOICE_CHANGE_EVENT, onVoiceChange);
  }, [disposeStream, stopPlayback]);

  useEffect(() => {
    if (useOpenAi || listenProgressIdx < 0) return;
    const baseSec = sumSentenceDurationsBefore(listenProgressIdx);
    browserSentenceAnchorRef.current = {
      idx: listenProgressIdx,
      atMs: performance.now(),
      baseSec,
    };
    setBrowserElapsedSec(baseSec);
  }, [listenProgressIdx, sumSentenceDurationsBefore, useOpenAi]);

  useEffect(() => {
    if (useOpenAi || listenState !== "playing" || listenProgressIdx < 0) {
      return;
    }
    let raf = 0;
    const tick = () => {
      const anchor = browserSentenceAnchorRef.current;
      const sentDur = sentenceDurations[listenProgressIdx] ?? 1;
      const base =
        anchor.idx === listenProgressIdx
          ? anchor.baseSec
          : sumSentenceDurationsBefore(listenProgressIdx);
      const intra =
        anchor.idx === listenProgressIdx
          ? (performance.now() - anchor.atMs) / 1000
          : 0;
      setBrowserElapsedSec(Math.min(base + intra, base + sentDur));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [
    listenProgressIdx,
    listenState,
    sentenceDurations,
    sumSentenceDurationsBefore,
    useOpenAi,
  ]);

  if (openAiReady === false && !articleBrowserSpeechSupported()) return null;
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

  const timeFromSentenceIndex = (idx: number) => {
    let t = 0;
    for (let i = 0; i < idx && i < sentenceDurations.length; i += 1) {
      t += sentenceDurations[i] ?? 1;
    }
    return t;
  };

  const sentenceIndexFromTime = (time: number) => {
    let acc = 0;
    for (let i = 0; i < allSentences.length; i += 1) {
      acc += sentenceDurations[i] ?? 1;
      if (acc >= time) return i;
    }
    return Math.max(0, allSentences.length - 1);
  };

  const previewTextAtProgress = (progress: number) => {
    if (!allSentences.length) return null;
    const duration = useOpenAi ? getOpenAiTotalDuration() : browserTotalDuration;
    const time = progress * duration;
    if (useOpenAi) {
      const timeline = getOpenAiSentenceTimeline();
      const idx = findSentenceAtGlobalTime(time, timeline);
      return idx >= 0 ? (allSentences[idx] ?? null) : null;
    }
    return allSentences[sentenceIndexFromTime(time)] ?? null;
  };

  void durationRevision;
  const transportDuration = useOpenAi
    ? getOpenAiTotalDuration()
    : browserTotalDuration;

  const openAiElapsedSec = useOpenAi ? getOpenAiGlobalTime() : 0;
  const openAiBufferedProgress = useOpenAi
    ? Math.min(
        1,
        getOpenAiBufferedSec() / Math.max(transportDuration, 1),
      )
    : null;

  const liveProgress = useOpenAi
    ? Math.min(1, openAiElapsedSec / Math.max(transportDuration, 1))
    : listenProgressIdx >= 0
      ? browserElapsedSec / transportDuration
      : 0;

  const displayProgress = scrubProgress ?? liveProgress;
  const elapsedSec = useOpenAi
    ? scrubProgress != null
      ? scrubProgress * transportDuration
      : openAiElapsedSec
    : scrubProgress != null
      ? scrubProgress * transportDuration
      : browserElapsedSec;

  const seekBarProgress = displayProgress;
  const seekBarBuffered =
    useOpenAi &&
    listenState !== "idle" &&
    openAiBufferedProgress != null &&
    openAiBufferedProgress > liveProgress + 0.002
      ? openAiBufferedProgress
      : null;
  const chunk0Ready = Boolean(ttsProgress && ttsProgress.current > 0);

  const transportHint = (() => {
    if (!useOpenAi || listenState !== "idle") return null;
    if (ttsProgress && ttsProgress.current < ttsProgress.total) {
      return t("articleListenProgress")
        .replace("{current}", String(ttsProgress.current))
        .replace("{total}", String(ttsProgress.total));
    }
    if (chunk0Ready) return t("articleListenSubtitleStream");
    return t("articleListenGenerating");
  })();

  const handleScrubChange = useCallback(
    (progress: number) => {
      setScrubProgress(progress);
    },
    [],
  );

  const currentSentenceIndex = (): number => {
    if (scrubProgress != null) {
      return sentenceIndexFromTime(scrubProgress * transportDuration);
    }
    if (listenProgressIdx >= 0) return listenProgressIdx;
    if (useOpenAi) {
      const timeline = getOpenAiSentenceTimeline();
      const idx = findSentenceAtGlobalTime(openAiElapsedSec, timeline);
      return idx >= 0 ? idx : 0;
    }
    return sentenceIndexFromTime(browserElapsedSec);
  };

  const jumpToSentence = (index: number) => {
    if (!allSentences.length) return;
    suppressFollowScrollUntilRef.current = 0;
    const idx = Math.max(0, Math.min(allSentences.length - 1, index));
    tryInjectListenMarkers();
    setScrubProgress(null);
    if (useOpenAi) {
      const timeline = getOpenAiSentenceTimeline();
      const startTime =
        timeline[idx]?.startTime ?? timeFromSentenceIndex(idx);
      seekOpenAiToProgress(startTime / Math.max(transportDuration, 1));
      return;
    }
    launchBrowserSpeech(idx);
  };

  const handleScrubEnd = (progress: number) => {
    suppressFollowScrollUntilRef.current = 0;
    setScrubProgress(null);
    tryInjectListenMarkers();
    if (!allSentences.length) return;
    const time = progress * transportDuration;
    const idx = useOpenAi
      ? findSentenceAtGlobalTime(
          time,
          getOpenAiSentenceTimeline(),
        )
      : sentenceIndexFromTime(time);
    if (idx >= 0) highlightSentence(idx);
    if (useOpenAi) {
      seekOpenAiToProgress(progress);
      return;
    }
    launchBrowserSpeech(Math.max(0, idx));
  };

  const pausePlayback = useCallback(() => {
    pausedRef.current = true;
    audioRef.current?.pause();
    speechRef.current?.pause();
    setListenState("paused");
  }, []);

  const resumePlayback = useCallback(() => {
    pausedRef.current = false;
    if (useOpenAi) {
      const audio = audioRef.current;
      if (audio?.src && audio.paused && !audio.ended) {
        void audio.play().catch(() => {});
        setListenState("playing");
      } else if (streamRef.current) {
        void playOpenAiChunk(playingChunkRef.current, audio?.currentTime ?? 0);
      } else {
        setListenState("playing");
      }
    } else {
      speechRef.current?.resume();
    }
  }, [playOpenAiChunk, useOpenAi]);

  const activeSentenceIdx = currentSentenceIndex();
  const canStepSentences = allSentences.length > 1 && listenState !== "buffering";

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
                  useOpenAi &&
                    listenState === "idle" &&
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

            <TtsVoiceSelect
              compact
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

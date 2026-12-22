"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, EyeOff, Loader2, Mic, Play, Square, Volume2 } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { compareDictation, dictationScore, type WordResult } from "@/lib/dictation-compare";
import type { ListeningTranscriptPartTimeline } from "@/lib/listening-transcript-timeline-types";
import { audioUrls, parseTranscriptSentences, useAudioSrc } from "@/components/listening/DictationPlayer";

/** One stretch of the recording with its own timing (the transcript's paragraph). */
type Unit = { text: string; startSec: number; endSec: number };

type Attempt = {
  heard: string;
  results: WordResult[];
  score: number;
  recordingUrl: string | null;
};

const SPEEDS = [0.75, 0.9, 1] as const;

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function speechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Shadowing: play one stretch of the recording, say it back the same way, then
 * see which words came out (browser speech recognition, free; Whisper only
 * when the browser has none) and compare your voice with the original.
 */
export function ShadowingPlayer({ setId, testId, part }: { setId: string; testId: string; part: number }) {
  const [data, setData] = useState<{ html: string; timelines: Record<string, ListeningTranscriptPartTimeline> } | null>(
    null,
  );
  const [failed, setFailed] = useState(false);
  const [idx, setIdx] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [showText, setShowText] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [working, setWorking] = useState(false);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [error, setError] = useState("");
  const audioRef = useRef<HTMLAudioElement>(null);
  const urls = useMemo(() => audioUrls(setId, testId, part), [setId, testId, part]);
  const [audioSrc, onAudioError] = useAudioSrc(urls);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const heardRef = useRef("");
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    let alive = true;
    const q = (kind: string) =>
      fetch(`/api/ielts-test-data?kind=${kind}&setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}`)
        .then((r) => (r.ok ? r.json() : { data: null }))
        .then((d: { data?: unknown }) => d.data ?? null);
    void Promise.all([q("listening-transcript"), q("listening-timeline")])
      .then(([html, timelines]) => {
        if (alive) setData({ html: typeof html === "string" ? html : "", timelines: (timelines ?? {}) as Record<string, ListeningTranscriptPartTimeline> });
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [setId, testId]);

  // One sentence per stretch when sentences are timed alone; a very short one
  // ("Yes.") joins the next. Untimed sentences share their paragraph's window,
  // so those are shadowed as the whole paragraph.
  const units = useMemo<Unit[]>(() => {
    const timeline = data?.timelines[String(part)];
    if (!data || !timeline?.paragraphs) return [];
    const out: Unit[] = [];
    for (const s of parseTranscriptSentences(data.html, part, timeline.paragraphs, timeline.sentences)) {
      const last = out[out.length - 1];
      const samePara = last && last.startSec === s.startSec && last.endSec === s.endSec;
      const tooShort =
        last &&
        last.endSec - last.startSec < 3 &&
        s.startSec - last.endSec < 1 &&
        s.endSec - last.startSec <= 12;
      if (last && samePara) last.text = `${last.text} ${s.text}`;
      else if (last && tooShort) {
        last.text = `${last.text} ${s.text}`;
        last.endSec = s.endSec;
      } else out.push({ text: s.text, startSec: s.startSec, endSec: s.endSec });
    }
    return out;
  }, [data, part]);

  const unit = units[idx] ?? null;

  const stopAudio = useCallback(() => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    audioRef.current?.pause();
    setPlaying(false);
  }, []);

  const playOriginal = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !unit) return;
    stopAudio();
    audio.playbackRate = speed;
    audio.currentTime = unit.startSec;
    void audio.play().then(() => {
      setPlaying(true);
      stopTimer.current = setTimeout(() => {
        audio.pause();
        setPlaying(false);
      }, ((unit.endSec - unit.startSec) / speed) * 1000 + 150);
    }).catch(() => setPlaying(false));
  }, [unit, speed, stopAudio]);

  // Reset when moving to another stretch.
  useEffect(() => {
    setAttempt((a) => {
      if (a?.recordingUrl) URL.revokeObjectURL(a.recordingUrl);
      return null;
    });
    setError("");
    stopAudio();
  }, [idx, stopAudio]);

  const finish = useCallback(
    async (blob: Blob | null) => {
      if (!unit) return;
      let heard = heardRef.current.trim();
      if (!heard && blob && blob.size > 2000) {
        // No speech recognition in this browser: Whisper.
        setWorking(true);
        try {
          const form = new FormData();
          form.append("audio", new File([blob], "shadow.webm", { type: blob.type || "audio/webm" }));
          form.append("raw", "1");
          const res = await authFetch("/api/ielts-speak-transcribe", { method: "POST", body: form });
          if (res.ok) heard = (((await res.json()) as { text?: string }).text ?? "").trim();
        } catch {
          /* shown below */
        } finally {
          setWorking(false);
        }
      }
      if (!heard) {
        setError("Không nghe rõ giọng bạn. Thử nói to và gần mic hơn.");
      }
      const results = compareDictation(unit.text, heard);
      setAttempt({
        heard,
        results,
        score: Math.round(dictationScore(results) * 100),
        recordingUrl: blob ? URL.createObjectURL(blob) : null,
      });
    },
    [unit],
  );

  const startRecording = async () => {
    if (recording || !unit) return;
    stopAudio();
    setError("");
    setAttempt(null);
    heardRef.current = "";
    chunksRef.current = [];
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Chưa cho phép dùng micro.");
      return;
    }
    const recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = chunksRef.current.length ? new Blob(chunksRef.current, { type: recorder.mimeType }) : null;
      // Give recognition a moment to deliver its last words.
      window.setTimeout(() => void finish(blob), 400);
    };
    recorderRef.current = recorder;
    recorder.start();

    const Ctor = speechRecognitionCtor();
    if (Ctor) {
      const rec = new Ctor();
      rec.lang = "en-GB";
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (e) => {
        let text = "";
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i]!;
          if (r.isFinal) text += ` ${r[0]!.transcript}`;
        }
        heardRef.current = text.trim();
      };
      rec.onerror = () => undefined;
      rec.onend = () => undefined;
      try {
        rec.start();
        recognitionRef.current = rec;
      } catch {
        recognitionRef.current = null;
      }
    }
    setRecording(true);
  };

  const stopRecording = () => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    recorderRef.current?.stop();
    recorderRef.current = null;
    setRecording(false);
  };

  if (failed) return <p className="text-sm text-rose-600">Không tải được bài nghe.</p>;
  if (!data) {
    return (
      <p className="flex items-center gap-2 text-sm text-zinc-500">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Đang tải…
      </p>
    );
  }
  if (!unit) return <p className="text-sm text-zinc-500">Phần này chưa có mốc thời gian để nhại lại.</p>;

  const btn =
    "inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800";

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <audio ref={audioRef} src={audioSrc} preload="auto" onError={onAudioError} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-500 dark:text-zinc-400">
        <div className="flex items-center gap-1">
          <button type="button" className={btn} disabled={idx === 0} onClick={() => setIdx((i) => i - 1)} aria-label="Previous">
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <span className="px-2 tabular-nums">
            {idx + 1} / {units.length}
          </span>
          <button
            type="button"
            className={btn}
            disabled={idx === units.length - 1}
            onClick={() => setIdx((i) => i + 1)}
            aria-label="Next"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <div className="flex items-center gap-1">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpeed(s)}
              className={`rounded-lg px-2 py-1 text-xs font-semibold ${
                speed === s ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              {s}×
            </button>
          ))}
          <button type="button" className={`${btn} ml-1`} onClick={() => setShowText((v) => !v)}>
            {showText ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            {showText ? "Ẩn chữ" : "Hiện chữ"}
          </button>
        </div>
      </div>

      <p
        className={`min-h-16 rounded-xl bg-zinc-50 px-4 py-3 text-base leading-8 text-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-100 ${
          showText || attempt ? "" : "select-none blur-sm"
        }`}
      >
        {attempt ? (
          attempt.results.map((r, i) => (
            <span
              key={i}
              className={
                r.status === "correct"
                  ? ""
                  : r.status === "missing"
                    ? "rounded bg-rose-100 px-0.5 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200"
                    : "rounded bg-amber-100 px-0.5 text-amber-900 dark:bg-amber-500/20 dark:text-amber-100"
              }
              title={r.status === "wrong" ? `Bạn nói: ${r.given}` : undefined}
            >
              {r.expected || r.given}{" "}
            </span>
          ))
        ) : (
          unit.text
        )}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={playing ? stopAudio : playOriginal} disabled={recording}>
          {playing ? <Square className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
          {playing ? "Dừng" : "Nghe bản gốc"}
        </button>
        {recording ? (
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700"
          >
            <Square className="h-4 w-4" aria-hidden /> Dừng ghi
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void startRecording()}
            disabled={working}
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {working ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Mic className="h-4 w-4" aria-hidden />}
            {working ? "Đang nghe lại…" : "Nói theo"}
          </button>
        )}
        {attempt?.recordingUrl ? (
          <button type="button" className={btn} onClick={() => void new Audio(attempt.recordingUrl!).play()}>
            <Volume2 className="h-4 w-4" aria-hidden /> Nghe giọng bạn
          </button>
        ) : null}
      </div>

      {error ? <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p> : null}

      {attempt ? (
        <div className="space-y-1 text-sm">
          <p className="font-semibold text-zinc-900 dark:text-zinc-50">
            Khớp {attempt.score}% ·{" "}
            <span className="font-normal text-zinc-500">
              đỏ = từ bị nuốt / không nghe ra, vàng = nói khác (rê chuột để xem)
            </span>
          </p>
          {attempt.heard ? <p className="text-xs text-zinc-500 dark:text-zinc-400">Máy nghe được: “{attempt.heard}”</p> : null}
        </div>
      ) : (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Nghe bản gốc, rồi bấm “Nói theo” và đọc lại cùng nhịp, cùng chỗ nhấn. Quen rồi thì ẩn chữ đi.
        </p>
      )}
    </div>
  );
}

/**
 * Preply in-lesson speaking meter — paste entire file in DevTools Console on preply.com.
 * (External script tags blocked by Preply CSP.) Copy from /preply-speaking-meter.html
 */
(function preplySpeakingMeter() {
  if (window.__preplySpeakingMeterStop) {
    window.__preplySpeakingMeterStop();
  }

  const HOLD_MS = 400;
  const CALIBRATE_MS = 2500;
  const AGORA_ON = 0.04;
  const RMS_GAIN = 10;
  const RMS_ON = 0.028;

  let speakingMs = 0;
  let isSpeaking = false;
  let hangUntil = 0;
  let lastTick = 0;
  let raf = 0;
  let pollTimer = 0;
  let audioCtx = null;
  let analyser = null;
  let analyserSource = null;
  let boundTrackId = "";
  let noiseFloor = 0;
  let calibrateUntil = 0;
  let calibrateSamples = 0;
  let calibrateSum = 0;
  let dynamicOn = RMS_ON;
  let calibrated = false;

  if (!window.__preplySpeakingMeterPatchedPC) {
    window.__preplySpeakingMeterPatchedPC = true;
    window.__preplySpeakingMeterPCs = [];
    window.__preplySpeakingMeterGUMTracks = [];
    const Ctor = window.RTCPeerConnection;
    if (typeof Ctor === "function") {
      window.RTCPeerConnection = function (...args) {
        const pc = new Ctor(...args);
        window.__preplySpeakingMeterPCs.push(pc);
        return pc;
      };
      window.RTCPeerConnection.prototype = Ctor.prototype;
    }
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = function (constraints) {
        return gum(constraints).then((stream) => {
          if (constraints && constraints.audio) {
            stream.getAudioTracks().forEach((t) => {
              window.__preplySpeakingMeterGUMTracks.push(t);
            });
          }
          return stream;
        });
      };
    }
  }

  const state = {
    source: "…",
    level: 0,
    raw: "—",
    muted: "?",
  };

  const box = document.createElement("div");
  box.id = "preply-speaking-meter-panel";
  box.setAttribute(
    "style",
    [
      "position:fixed",
      "top:12px",
      "right:12px",
      "z-index:2147483646",
      "font:13px/1.45 system-ui,sans-serif",
      "color:#fff",
      "background:rgba(0,0,0,.82)",
      "padding:10px 12px",
      "border-radius:8px",
      "min-width:240px",
      "box-shadow:0 4px 20px rgba(0,0,0,.35)",
      "pointer-events:none",
    ].join(";"),
  );
  box.innerHTML =
    "<div style='font-weight:600;margin-bottom:6px'>Preply phút nói (test)</div>" +
    "<div id='psm-line1'>Nguồn: …</div>" +
    "<div id='psm-line2'>Level: —</div>" +
    "<div id='psm-line3'>Đang nói: no · 0.0 s (0.00 phút)</div>" +
    "<div id='psm-line4' style='opacity:.75;font-size:11px;margin-top:4px'>Calibrating…</div>";
  document.documentElement.appendChild(box);

  const el = (id) => document.getElementById(id);

  function setLines() {
    const l1 = el("psm-line1");
    const l2 = el("psm-line2");
    const l3 = el("psm-line3");
    const l4 = el("psm-line4");
    if (!l1) return;
    l1.textContent = "Nguồn: " + state.source + (state.muted !== "?" ? " · mute:" + state.muted : "");
    l2.textContent =
      "Level: " +
      state.level.toFixed(3) +
      " · raw: " +
      state.raw +
      " · ngưỡng ≥" +
      dynamicOn.toFixed(3);
    l3.textContent =
      "Đang nói: " +
      (isSpeaking ? "yes" : "no") +
      " · " +
      (speakingMs / 1000).toFixed(1) +
      " s (" +
      (speakingMs / 60_000).toFixed(2) +
      " phút)";
    if (l4) {
      if (state.source.startsWith("chưa thấy")) {
        l4.textContent =
          "→ Tắt rồi BẬT lại nút Mic Preply (hoặc reload + dán script trước khi Join)";
      } else if (performance.now() < calibrateUntil) {
        l4.textContent = "Đang hiệu chỉnh noise (~2.5s) — im lặng nếu được";
      } else {
        l4.textContent = "Stop: __preplySpeakingMeterStop()";
      }
    }
  }

  function walkObjects(root, visit, depth, maxDepth, seen) {
    if (!root || depth > maxDepth) return;
    if (typeof root !== "object" && typeof root !== "function") return;
    if (seen.has(root)) return;
    seen.add(root);
    visit(root);
    if (depth >= maxDepth) return;
    const keys = [];
    try {
      keys.push(...Object.keys(root));
    } catch {
      return;
    }
    for (const k of keys) {
      if (k === "parent" || k === "top" || k === "window" || k === "document") continue;
      let child;
      try {
        child = root[k];
      } catch {
        continue;
      }
      if (child && (typeof child === "object" || typeof child === "function")) {
        walkObjects(child, visit, depth + 1, maxDepth, seen);
      }
    }
  }

  function forEachWindow(win, fn) {
    try {
      fn(win);
    } catch {
      /* cross-origin */
    }
    try {
      for (let i = 0; i < win.frames.length; i++) {
        forEachWindow(win.frames[i], fn);
      }
    } catch {
      /* */
    }
  }

  let agoraGetter = null;
  let agoraFoundAt = 0;
  let cachedTracks = [];
  let cachedTracksAt = 0;

  function bindAgoraGetter(obj) {
    if (!obj || typeof obj.getVolumeLevel !== "function") return null;
    try {
      const probe = obj.getVolumeLevel();
      if (typeof probe !== "number" || Number.isNaN(probe)) return null;
      /* volume 0 khi im lặng vẫn hợp lệ */
      const getter = () => {
        const x = obj.getVolumeLevel();
        if (typeof x !== "number" || Number.isNaN(x)) return 0;
        return x > 1 ? x / 255 : x;
      };
      getter._obj = obj;
      return getter;
    } catch {
      return null;
    }
  }

  function findAgoraVolumeGetter() {
    if (agoraGetter && performance.now() - agoraFoundAt < 30_000) {
      return agoraGetter;
    }
    let found = null;

    forEachWindow(window, (win) => {
      if (found) return;
      for (const key of ["AgoraRTC", "agoraRtc", "RtcEngine"]) {
        try {
          const mod = win[key];
          if (!mod) continue;
          const candidates = [mod, mod.default, mod.AgoraRTC];
          for (const c of candidates) {
            if (!c) continue;
            found = bindAgoraGetter(c._localAudioTrack || c.localAudioTrack);
            if (found) break;
          }
        } catch {
          /* */
        }
      }
    });

    const seen = new WeakSet();
    forEachWindow(window, (win) => {
      if (found) return;
      walkObjects(
        win,
        (obj) => {
          if (found) return;
          const getter = bindAgoraGetter(obj);
          if (getter) found = getter;
        },
        0,
        6,
        seen,
      );
    });
    if (found) {
      agoraGetter = found;
      agoraFoundAt = performance.now();
    }
    return found;
  }

  function collectLiveAudioTracks() {
    const now = performance.now();
    if (cachedTracks.length && now - cachedTracksAt < 350) {
      return cachedTracks;
    }

    const out = [];
    const add = (t) => {
      if (t && t.kind === "audio" && t.readyState === "live" && !out.includes(t)) {
        out.push(t);
      }
    };

    const gumList = window.__preplySpeakingMeterGUMTracks;
    if (Array.isArray(gumList)) {
      gumList.forEach(add);
    }

    document.querySelectorAll("video,audio").forEach((node) => {
      const stream = node.srcObject;
      if (stream instanceof MediaStream) {
        stream.getAudioTracks().forEach(add);
      }
    });

    const seen = new WeakSet();
    forEachWindow(window, (win) => {
      try {
        win.document.querySelectorAll("video,audio").forEach((node) => {
          const stream = node.srcObject;
          if (stream instanceof MediaStream) {
            stream.getAudioTracks().forEach(add);
          }
        });
      } catch {
        /* */
      }
      walkObjects(
        win,
        (obj) => {
          if (obj instanceof MediaStreamTrack) {
            add(obj);
            return;
          }
          if (!obj || typeof obj !== "object") return;
          if (obj._mediaStreamTrack) add(obj._mediaStreamTrack);
          if (typeof obj.getMediaStreamTrack === "function") {
            try {
              add(obj.getMediaStreamTrack());
            } catch {
              /* */
            }
          }
          if (!agoraGetter) {
            const g = bindAgoraGetter(obj);
            if (g) {
              agoraGetter = g;
              agoraFoundAt = performance.now();
            }
          }
        },
        0,
        7,
        seen,
      );
    });

    out.sort((a, b) => {
      const score = (t) =>
        (t.id && t.id.includes("mic") ? 4 : 0) +
        (t.enabled ? 2 : 0) +
        (t.muted ? 0 : 1);
      return score(b) - score(a);
    });

    cachedTracks = out;
    cachedTracksAt = now;
    return out;
  }

  function rmsFromAnalyser() {
    if (!analyser) return 0;
    const data = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / data.length) * RMS_GAIN);
  }

  function ensureAnalyser(track) {
    if (!track || track.id === boundTrackId) return;
    boundTrackId = track.id;
    if (analyserSource) {
      try {
        analyserSource.disconnect();
      } catch {
        /* */
      }
    }
    if (!audioCtx) {
      audioCtx = new AudioContext();
    }
    if (!analyser) {
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.35;
    }
    analyserSource = audioCtx.createMediaStreamSource(new MediaStream([track]));
    analyserSource.connect(analyser);
    void audioCtx.resume();
  }

  function readLevel() {
    const agora = findAgoraVolumeGetter();
    if (agora) {
      try {
        const obj = agora._obj;
        if (obj && typeof obj.muted === "boolean") {
          state.muted = obj.muted ? "yes" : "no";
        } else if (obj && typeof obj.isMuted === "boolean") {
          state.muted = obj.isMuted ? "yes" : "no";
        }
        const v = agora();
        state.source = "Agora getVolumeLevel";
        state.raw = v.toFixed(3);
        return v;
      } catch {
        agoraGetter = null;
      }
    }

    const tracks = collectLiveAudioTracks();
    if (tracks.length) {
      const t = tracks[0];
      ensureAnalyser(t);
      const v = rmsFromAnalyser();
      state.source = "WebAudio RMS (lesson track)";
      state.raw = t.id || t.label || "?";
      const softMute = t.muted || t.enabled === false;
      state.muted = softMute ? "yes" : "no";
      return v;
    }

    state.source = "chưa thấy track — thử tắt/bật Mic 1 lần";
    state.raw = "—";
    return 0;
  }

  function tick(now) {
    const level = readLevel();
    state.level = level;

    if (now < calibrateUntil && level > 0 && level < 0.2) {
      calibrateSum += level;
      calibrateSamples += 1;
    }

    if (!calibrated && calibrateSamples > 8 && now >= calibrateUntil) {
      noiseFloor = calibrateSum / calibrateSamples;
      const margin = state.source.startsWith("Agora") ? 0.015 : 0.012;
      dynamicOn = Math.max(
        state.source.startsWith("Agora") ? AGORA_ON : RMS_ON,
        noiseFloor + margin,
      );
      calibrated = true;
    }

    const onT = dynamicOn;
    const offT = Math.max(0.008, onT - (state.source.startsWith("Agora") ? 0.012 : 0.01));

    if (lastTick > 0) {
      const dt = now - lastTick;
      const loudNow = isSpeaking ? level >= offT : level >= onT;
      if (loudNow) {
        hangUntil = now + HOLD_MS;
        isSpeaking = true;
      } else if (now >= hangUntil) {
        isSpeaking = false;
      }
      if (isSpeaking && state.muted !== "yes") {
        speakingMs += dt;
      }
    }
    lastTick = now;
    setLines();
    raf = requestAnimationFrame(tick);
  }

  calibrateUntil = performance.now() + CALIBRATE_MS;
  pollTimer = window.setInterval(() => {
    cachedTracksAt = 0;
    findAgoraVolumeGetter();
    collectLiveAudioTracks();
  }, 600);

  raf = requestAnimationFrame(tick);
  setLines();

  window.__preplySpeakingMeterStop = function stop() {
    cancelAnimationFrame(raf);
    clearInterval(pollTimer);
    if (analyserSource) {
      try {
        analyserSource.disconnect();
      } catch {
        /* */
      }
    }
    if (audioCtx) void audioCtx.close();
    const p = document.getElementById("preply-speaking-meter-panel");
    if (p) p.remove();
    delete window.__preplySpeakingMeterStop;
    console.log("[preply-speaking-meter] stopped. speakingMs=", speakingMs);
  };

  console.log(
    "[preply-speaking-meter] started. Stop: __preplySpeakingMeterStop() | speakingMs resets on reload",
  );
})();

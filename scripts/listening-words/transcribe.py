"""Word timings for every Cambridge Listening part, with Whisper running on the Mac (free).

    uv run --python 3.12 --with mlx-whisper python scripts/listening-words/transcribe.py KEYS_FILE

KEYS_FILE has one key a line, like cambridge-18:test-3|2, optionally followed by
fallback audio URLs (space separated) for parts the bucket does not have. Audio is cached in
.cache/listening-audio-mp3/, words written to .cache/listening-words/<key>.json
as [[word, start, end], ...]. Parts already done are skipped, so it can be stopped
and run again.
"""
import json, os, sys, time, urllib.request

import mlx_whisper

AUDIO_BASE = "https://pub-07cb27fc21e14030b9a45e98dc04b6ee.r2.dev"
MODEL = os.environ.get("WHISPER_MODEL", "mlx-community/whisper-small.en-mlx")
ROOT = os.getcwd()
AUDIO_DIR = os.path.join(ROOT, ".cache/listening-audio-mp3")
OUT_DIR = os.path.join(ROOT, ".cache/listening-words")
os.makedirs(AUDIO_DIR, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)


def safe(key: str) -> str:
    return key.replace(":", "__").replace("|", "_p")


def audio_for(key: str, fallbacks: list[str]) -> str:
    set_id, rest = key.split(":")
    test_id, part = rest.split("|")
    path = os.path.join(AUDIO_DIR, f"{safe(key)}.mp3")
    if os.path.exists(path):
        return path
    last = None
    for url in [f"{AUDIO_BASE}/{set_id}/{test_id}/part-{part}.mp3", *fallbacks]:
        tmp = path + ".part"
        try:
            # The bucket refuses Python's default User-Agent.
            req = urllib.request.Request(url, headers={"User-Agent": "curl/8.7.1"})
            with urllib.request.urlopen(req, timeout=120) as res, open(tmp, "wb") as f:
                f.write(res.read())
            os.replace(tmp, path)
            return path
        except Exception as e:
            last = e
    raise last


lines = [k.split() for k in open(sys.argv[1]) if k.strip()]
keys = [l[0] for l in lines]
fallback_urls = {l[0]: l[1:] for l in lines}
t_all = time.time()
for i, key in enumerate(keys, 1):
    out = os.path.join(OUT_DIR, f"{safe(key)}.json")
    if os.path.exists(out):
        continue
    t0 = time.time()
    try:
        audio = audio_for(key, fallback_urls.get(key, []))
        r = mlx_whisper.transcribe(
            audio,
            path_or_hf_repo=MODEL,
            language="en",
            word_timestamps=True,
            condition_on_previous_text=False,
        )
    except Exception as e:  # keep going; the part is retried on the next run
        print(f"[{i}/{len(keys)}] {key} FAILED {e}", flush=True)
        continue
    words = [
        [w["word"].strip(), round(w["start"], 2), round(w["end"], 2)]
        for seg in r.get("segments", [])
        for w in seg.get("words", [])
        if w["word"].strip()
    ]
    with open(out + ".tmp", "w") as f:
        json.dump({"key": key, "model": MODEL, "words": words}, f, separators=(",", ":"))
    os.replace(out + ".tmp", out)
    print(f"[{i}/{len(keys)}] {key} {len(words)} words {time.time() - t0:.0f}s (total {time.time() - t_all:.0f}s)", flush=True)
print("done", flush=True)

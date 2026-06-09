/** Parsed YouTube `playerStoryboardSpecRenderer.spec` level. */
export type YoutubeStoryboardLevel = {
  templateUrl: string;
  thumbWidth: number;
  thumbHeight: number;
  thumbCount: number;
  cols: number;
  rows: number;
  /** Seconds between storyboard frames. */
  intervalSec: number;
};

export type YoutubeStoryboardTile = {
  imageUrl: string;
  thumbWidth: number;
  thumbHeight: number;
  offsetX: number;
  offsetY: number;
};

/** Parse storyboard spec string from YouTube player response. */
export function parseYoutubeStoryboardSpec(spec: string): YoutubeStoryboardLevel[] {
  const parts = spec.split("|");
  if (parts.length < 2) return [];
  const templateUrl = parts[0]!;
  const levels: YoutubeStoryboardLevel[] = [];

  for (let i = 1; i < parts.length; i++) {
    const chunks = parts[i]!.split("#");
    if (chunks.length < 6) continue;
    const thumbWidth = Number(chunks[0]);
    const thumbHeight = Number(chunks[1]);
    const thumbCount = Number(chunks[2]);
    const cols = Number(chunks[3]);
    const rows = Number(chunks[4]);
    const intervalRaw = Number(chunks[5]);
    if (
      !Number.isFinite(thumbWidth) ||
      !Number.isFinite(thumbHeight) ||
      thumbCount <= 0 ||
      cols <= 0 ||
      rows <= 0
    ) {
      continue;
    }
    const intervalSec =
      intervalRaw >= 1000 ? intervalRaw / 1000 : intervalRaw > 0 ? intervalRaw : 5;
    levels.push({
      templateUrl,
      thumbWidth,
      thumbHeight,
      thumbCount,
      cols,
      rows,
      intervalSec,
    });
  }

  return levels;
}

/** Pick best level for a time index (higher res when available). */
function pickLevel(
  levels: YoutubeStoryboardLevel[],
  frameIndex: number,
): YoutubeStoryboardLevel {
  for (let i = levels.length - 1; i >= 0; i--) {
    const lv = levels[i]!;
    if (frameIndex < lv.thumbCount) return lv;
  }
  return levels[levels.length - 1]!;
}

export function youtubeStoryboardTileAt(
  levels: YoutubeStoryboardLevel[],
  timeSec: number,
): YoutubeStoryboardTile | null {
  if (levels.length === 0 || !Number.isFinite(timeSec) || timeSec < 0) {
    return null;
  }
  const lv0 = levels[0]!;
  const frameIndex = Math.max(
    0,
    Math.min(lv0.thumbCount - 1, Math.floor(timeSec / lv0.intervalSec)),
  );
  const lv = pickLevel(levels, frameIndex);
  const perSheet = lv.cols * lv.rows;
  const sheetIndex = Math.floor(frameIndex / perSheet);
  const posInSheet = frameIndex % perSheet;
  const col = posInSheet % lv.cols;
  const row = Math.floor(posInSheet / lv.cols);
  const levelIndex = levels.indexOf(lv);

  const imageUrl = lv.templateUrl
    .replace("$L", String(levelIndex))
    .replace("$N", String(sheetIndex));

  return {
    imageUrl,
    thumbWidth: lv.thumbWidth,
    thumbHeight: lv.thumbHeight,
    offsetX: col * lv.thumbWidth,
    offsetY: row * lv.thumbHeight,
  };
}

export function extractStoryboardSpecFromHtml(html: string): string | null {
  const patterns = [
    /"playerStoryboardSpecRenderer":\{"spec":"((?:\\.|[^"\\])*)"/,
    /"storyboard_spec":"((?:\\.|[^"\\])*)"/,
    /"playerStoryboardSpecRenderer"\s*,\s*"spec"\s*:\s*"((?:\\.|[^"\\])*)"/,
  ];
  for (const re of patterns) {
    const m = re.exec(html);
    if (m?.[1]) {
      return m[1].replace(/\\u0026/g, "&").replace(/\\\//g, "/");
    }
  }
  return null;
}

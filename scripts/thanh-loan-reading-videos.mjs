import { JSDOM } from "jsdom";

const YOUTUBE_ID = /^[a-zA-Z0-9_-]{6,20}$/;

function postContentRoot(doc) {
  return (
    doc.querySelector("#ftwp-postcontent") ||
    doc.querySelector(".entry-content") ||
    doc.body
  );
}

/** Map passage number → YouTube video id (from raw blog HTML). */
export function extractPassageYoutubeIds(rawHtml) {
  const doc = new JSDOM(rawHtml).window.document;
  const content = postContentRoot(doc);
  const headings = [...content.querySelectorAll("h2")].filter((h) =>
    /passage\s*\d/i.test(h.textContent ?? ""),
  );
  const videos = {};
  for (const h of headings) {
    const m = (h.textContent ?? "").match(/passage\s*(\d)/i);
    if (!m) continue;
    const partNum = Number(m[1]);
    let node = h.nextElementSibling;
    for (let step = 0; node && step < 20; step += 1) {
      if (/^h2$/i.test(node.tagName)) break;
      const iframe =
        node.tagName === "IFRAME"
          ? node
          : node.querySelector?.("iframe[src*='youtube']");
      if (iframe) {
        const id = iframe.getAttribute("src")?.match(/embed\/([a-zA-Z0-9_-]+)/)?.[1];
        if (id && YOUTUBE_ID.test(id)) videos[partNum] = id;
        break;
      }
      node = node.nextElementSibling;
    }
  }
  return videos;
}

export function youtubeEmbedMarkup(videoId, title = "IELTS Reading walkthrough") {
  if (!YOUTUBE_ID.test(videoId)) return "";
  const safeTitle = title.replace(/"/g, "&quot;");
  const src = `https://www.youtube.com/embed/${videoId}`;
  return `<div class="tl-youtube-embed" style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;max-width:42rem;margin:1rem 0;border-radius:0.5rem;background:#000"><iframe src="${src}" title="${safeTitle}" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
}

export function injectPassageVideos(parts, videoIds, title = "") {
  const out = { ...parts };
  for (const [partKey, videoId] of Object.entries(videoIds)) {
    const html = parts[partKey];
    if (!html || !videoId) continue;
    if (html.includes(`youtube.com/embed/${videoId}`)) {
      out[partKey] = html;
      continue;
    }
    const embed = youtubeEmbedMarkup(videoId, title);
    if (!embed) continue;
    out[partKey] = html.replace(/(<h2[^>]*>[\s\S]*?<\/h2>)/i, `$1${embed}`);
  }
  return out;
}

/**
 * Dev only: the YouTube player of the music icon, served from http://localhost.
 * Music labels refuse to play inside a page whose address is an IP (error 150), and
 * the dev app runs at 127.0.0.1. The app frames this page and talks to it with
 * postMessage (lib/music-yt-player.ts). The deployed site has a real domain.
 */
export const dynamic = "force-dynamic";

const PAGE = `<!doctype html><meta charset="utf-8"><style>html,body,#p,iframe{margin:0;width:100%;height:100%;border:0}</style><div id="p"></div>
<script>
const q = new URLSearchParams(location.search);
const app = "http://127.0.0.1:" + location.port;
const send = (m) => parent.postMessage({ musicEmbed: true, ...m }, app);
let player;
const state = () => ({ t: player.getCurrentTime() || 0, d: player.getDuration() || 0, s: player.getPlayerState() });
window.onYouTubeIframeAPIReady = () => {
  new YT.Player("p", {
    videoId: q.get("v"), width: "100%", height: "100%",
    playerVars: { autoplay: q.get("autoplay") === "1" ? 1 : 0, controls: 0, rel: 0, iv_load_policy: 3, disablekb: 1, fs: 0, playsinline: 1, origin: location.origin },
    events: {
      onReady: (e) => { player = e.target; send({ type: "ready", ...state() }); setInterval(() => send({ type: "tick", ...state() }), 250); },
      onStateChange: (e) => { player = e.target; send({ type: "state", ...state(), s: e.data }); },
      onError: (e) => send({ type: "error", code: e.data }),
    },
  });
};
addEventListener("message", (e) => {
  if (e.origin !== app || e.source !== parent || !player) return;
  const { cmd, sec } = e.data || {};
  if (cmd === "play") player.playVideo();
  else if (cmd === "pause") player.pauseVideo();
  else if (cmd === "seek") player.seekTo(Number(sec) || 0, true);
});
</script>
<script src="https://www.youtube.com/iframe_api"></script>`;

export function GET() {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });
  return new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

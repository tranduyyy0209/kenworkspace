"use client";

type SubtitleStyle = {
  hoverHide: boolean;
  bgOpacity: number;
};

type Props = {
  subtitleOverlay: string;
  subtitleUrl: string;
  subtitleStyle: SubtitleStyle;
  subtitleFontPx: number;
  hoverHideHint?: string;
};

/** Current cue on the video — full list lives in the side panel. */
export function WatchPartySubtitleOverlay({
  subtitleOverlay,
  subtitleUrl,
  subtitleStyle,
  subtitleFontPx,
  hoverHideHint,
}: Props) {
  if (!subtitleUrl || !subtitleOverlay) {
    return null;
  }

  return (
    <div
      className={`watch-party-subtitle-overlay${
        subtitleStyle.hoverHide ? " watch-party-subtitle-hover-hide" : ""
      }`}
      style={
        {
          "--watch-sub-size": `${subtitleFontPx}px`,
          "--watch-sub-bg": `rgba(0,0,0,${subtitleStyle.bgOpacity / 100})`,
        } as React.CSSProperties
      }
      aria-live="polite"
      title={subtitleStyle.hoverHide ? hoverHideHint : undefined}
    >
      {subtitleOverlay.split("\n").map((line, i) => (
        <p key={`${i}-${line}`}>{line}</p>
      ))}
    </div>
  );
}

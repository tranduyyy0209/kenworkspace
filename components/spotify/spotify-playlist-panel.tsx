"use client";

import { memo } from "react";
import { ChevronDown, ListMusic, Loader2 } from "lucide-react";
import type { TranslationKey } from "@/lib/i18n";
import { SpotifyErrorAlert } from "@/components/spotify/spotify-error-alert";
import type { SpotifySearchTrackRow } from "@/components/spotify/spotify-search-types";
import { SpotifyTrackResultItem } from "@/components/spotify/spotify-track-result-item";

type Translate = (key: TranslationKey) => string;

export type SpotifyPlaylistRowLite = { id: string; name: string; uri: string };

export const SpotifyPlaylistPanel = memo(function SpotifyPlaylistPanel({
  t,
  playlists,
  playlistsLoading,
  playlistsLoadFailed,
  selectedPlaylistId,
  onSelectPlaylist,
  playlistTracks,
  playlistTracksLoading,
  playlistTracksError,
  /** True while tracks are loading or the track list failed — play buttons stay off. */
  tracksPlayDisabled,
  onPlayTrack,
  /** Shown under track-load errors so users can force Spotify consent again (scopes). */
  onReconnectForPlaylistTracks,
  maxHeightClass,
}: {
  t: Translate;
  playlists: SpotifyPlaylistRowLite[];
  playlistsLoading: boolean;
  playlistsLoadFailed: boolean;
  selectedPlaylistId: string | null;
  onSelectPlaylist: (pl: SpotifyPlaylistRowLite) => void;
  playlistTracks: SpotifySearchTrackRow[];
  playlistTracksLoading: boolean;
  playlistTracksError: string | null;
  tracksPlayDisabled: boolean;
  onPlayTrack: (uri: string) => void;
  onReconnectForPlaylistTracks?: () => void;
  maxHeightClass: string;
}) {
  return (
    <div
      className={`flex min-h-0 w-full flex-1 flex-col ${maxHeightClass} overflow-hidden bg-gradient-to-b from-white via-white to-zinc-50/80 dark:from-zinc-900 dark:via-zinc-900 dark:to-zinc-950/80`}
    >
      <div className="shrink-0 border-b border-zinc-100/90 px-4 py-2 dark:border-zinc-800/90">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
          {t("spotifyPlaylistLibraryHeading")}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4 pt-2">
        {playlistsLoading ? (
          <div className="flex justify-center py-14 text-zinc-400">
            <Loader2 className="h-8 w-8 animate-spin text-zinc-500 dark:text-zinc-400" />
          </div>
        ) : playlistsLoadFailed ? (
          <SpotifyErrorAlert message={t("spotifyPlaylistsLoadFailed")} />
        ) : playlists.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-zinc-200/90 bg-zinc-50/50 px-4 py-10 text-center dark:border-zinc-700/80 dark:bg-zinc-800/30">
            <ListMusic className="h-8 w-8 text-zinc-400" aria-hidden />
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {t("spotifyPlaylistsEmpty")}
            </p>
          </div>
        ) : (
          <ul className="space-y-0.5">
            {playlists.map((pl) => {
              const expanded = selectedPlaylistId === pl.id;
              return (
                <li key={pl.id}>
                  <button
                    type="button"
                    onClick={() => onSelectPlaylist(pl)}
                    aria-expanded={expanded}
                    className={`group flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition duration-200 ${
                      expanded
                        ? "bg-zinc-100/90 dark:bg-zinc-800/80"
                        : "hover:bg-zinc-100/90 dark:hover:bg-zinc-800/80"
                    }`}
                  >
                    <div
                      className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-zinc-200/90 to-zinc-100 ring-1 ring-zinc-900/5 dark:from-zinc-700 dark:to-zinc-800 dark:ring-white/10 ${
                        expanded ? "ring-zinc-400/30 dark:ring-zinc-500/40" : ""
                      }`}
                    >
                      <ListMusic
                        className="h-5 w-5 text-zinc-700 dark:text-zinc-200"
                        aria-hidden
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
                        {pl.name}
                      </p>
                      <p className="truncate text-sm text-zinc-500 dark:text-zinc-400">
                        {t("spotifyPlaylistsTab")}
                      </p>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-zinc-400 transition duration-200 dark:text-zinc-500 ${
                        expanded ? "rotate-180" : ""
                      }`}
                      aria-hidden
                    />
                  </button>

                  {expanded ? (
                    <div className="ml-3 border-l border-zinc-200/90 pl-1 dark:border-zinc-700/90">
                      {playlistTracksLoading ? (
                        <div className="flex justify-center py-8 text-zinc-400">
                          <Loader2 className="h-6 w-6 animate-spin text-zinc-500 dark:text-zinc-400" />
                        </div>
                      ) : playlistTracksError ? (
                        <div className="flex flex-col gap-3 px-2 py-3">
                          <SpotifyErrorAlert message={playlistTracksError} />
                          {onReconnectForPlaylistTracks ? (
                            <button
                              type="button"
                              onClick={() => onReconnectForPlaylistTracks()}
                              className="self-center rounded-full border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                            >
                              {t("spotifyPlaylistTracksReconnectCta")}
                            </button>
                          ) : null}
                        </div>
                      ) : playlistTracks.length === 0 ? (
                        <p className="px-3 py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
                          {t("spotifyPlaylistTracksEmpty")}
                        </p>
                      ) : (
                        <ul className="space-y-0.5 py-1">
                          {playlistTracks.map((tr) => (
                            <SpotifyTrackResultItem
                              key={tr.uri}
                              track={tr}
                              playDisabled={tracksPlayDisabled}
                              onPlay={() => onPlayTrack(tr.uri)}
                            />
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
});

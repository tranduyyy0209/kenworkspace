import { FOOTBALL_READ_BODY_CLASS } from "@/lib/football-read-body-class";

/**
 * Reader body for the translated news pages (Football, VnExpress): the
 * football text styles, but every photo in the same tidy frame (full text
 * width, 16:9, cropped to fill) with a small centred caption, so portrait,
 * landscape and collage photos no longer jump the layout around.
 */
const FIGURE_CLASSES = [
  "[&_figure]:mx-auto [&_figure]:my-8 [&_figure]:w-full [&_figure]:max-w-2xl",
  "[&_figure>img]:block [&_figure>img]:aspect-[16/9] [&_figure>img]:w-full [&_figure>img]:rounded-xl [&_figure>img]:bg-zinc-100 [&_figure>img]:object-cover [&_figure>img]:object-[center_30%] dark:[&_figure>img]:bg-zinc-800",
  "[&_figure_figcaption]:mx-auto [&_figure_figcaption]:mt-2 [&_figure_figcaption]:max-w-xl [&_figure_figcaption]:text-center [&_figure_figcaption]:text-[13px] [&_figure_figcaption]:leading-snug [&_figure_figcaption]:text-zinc-500 dark:[&_figure_figcaption]:text-zinc-400",
].join(" ");

export const TRANSLATED_READ_BODY_CLASS = [
  ...FOOTBALL_READ_BODY_CLASS.split(" ").filter((c) => !c.includes("figure")),
  FIGURE_CLASSES,
].join(" ");

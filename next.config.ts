import type { NextConfig } from "next";
const nextConfig: NextConfig = {
    /** Dev only: open the dev server from my other devices through `tailscale serve`. */
    allowedDevOrigins: ["**.ts.net"],
    /** Bundle the catalogue + word-list JSONs into the routes that read
     *  them from disk at runtime. The chess library itself moved to
     *  Supabase Postgres, so no SQLite files are bundled anymore. */
    outputFileTracingIncludes: {
        "/api/chess/themes": [
            "./data/themes.json",
            "./data/chess-puzzles.json",
        ],
        "/api/chess/themes/[key]": [
            "./data/themes.json",
            "./data/chess-puzzles.json",
            "./data/openings.json",
        ],
        "/api/chess/openings": [
            "./data/openings.json",
            "./data/chess-puzzles.json",
        ],
        "/api/chess/openings/[key]": [
            "./data/openings.json",
            "./data/chess-puzzles.json",
        ],
        "/api/chess/puzzles/library": [
            "./data/themes.json",
            "./data/openings.json",
        ],
        "/api/chess/puzzles/next": [
            "./data/themes.json",
            "./data/openings.json",
        ],
        "/api/search-suggestions": ["./data/common-words.json"],
    },
    /**
     * Keep serverless traces small on Netlify (faster packaging + less upload).
     */
    outputFileTracingExcludes: {
        "*": [
            "**/public/**",
            "**/public/stockfish.js",
            "**/stockfish.js",
            "**/stockfish.wasm",
            "**/stockfish.*.wasm",
            "**/node_modules/**/*.wasm",
            // Belt-and-suspenders: dev-only Lichess source files. Should
            // never be reachable now that the chess code path doesn't read
            // from `data/`, but excluding them costs nothing.
            "**/data/puzzles.sqlite",
            "**/data/puzzles.sqlite-shm",
            "**/data/puzzles.sqlite-wal",
            "**/data/puzzles-prod.sqlite",
            "**/data/progress.sqlite",
            "**/data/lichess_db_puzzle.csv",
            "**/data/lichess_db_puzzle.csv.zst",
            // ffmpeg (37 MB) only packages videos, which cannot finish in a
            // 30 s Netlify function: keep it out of the deployed bundle.
            ...(process.env.NETLIFY ? ["**/node_modules/@ffmpeg-installer/**"] : []),
            // Local runtime caches (e.g. Google TTS clips): never part of a deploy.
            "**/.data/**",
        ],
    },
    serverExternalPackages: [
        "pdf-parse",
        "pdfjs-dist",
        "@napi-rs/canvas",
        "mammoth",
        "xlsx",
        "linkedom",
        "@mozilla/readability",
        "fluent-ffmpeg",
        "@ffmpeg-installer/ffmpeg",
        // pg has its own native binding (pg-native is optional, default is
        // pure JS, but we keep it external so webpack doesn't try to
        // bundle the connection-pool internals).
        "pg",
        // ws bundles optional native bindings (bufferutil/utf-8-validate) that
        // webpack stubs incorrectly, causing "bufferUtil.mask is not a function".
        "ws",
        "bufferutil",
        "utf-8-validate",
    ],
    // Dev only: keep pages compiled for an hour. By default they are dropped after a minute and
    // compiling one again can reload every open tab, which loses a Speaking answer.
    onDemandEntries: { maxInactiveAge: 60 * 60 * 1000, pagesBufferLength: 50 },
    // Off: in development it runs every effect twice, so every page asked the server for its data twice.
    reactStrictMode: false,
    turbopack: {},
    async redirects() {
        return [
            // Here and not in a page: a page that only redirects still loads the app twice.
            { source: "/ielts", destination: "/ielts/reading", permanent: false },
            { source: "/reading/practice", destination: "/ielts/reading?view=type", permanent: false },
            { source: "/listening/practice", destination: "/ielts/listening?view=type", permanent: false },
            {
                source: "/cv",
                destination: "/cv/index.html",
                permanent: false,
            },
            {
                source: "/cv/",
                destination: "/cv/index.html",
                permanent: false,
            },
            {
                source: "/translate-popup",
                destination: "/define-popup?mode=translate",
                permanent: false,
            },
            {
                source: "/notes/diary",
                destination: "/diary",
                permanent: true,
            },
            {
                source: "/notes/diary/:path*",
                destination: "/diary/:path*",
                permanent: true,
            },
            {
                source: "/ielts-reading",
                destination: "/ielts/reading",
                permanent: true,
            },
            {
                source: "/ielts-reading/:setId/:testId",
                destination: "/reading/:setId/:testId",
                permanent: true,
            },
            {
                source: "/reading",
                destination: "/ielts/reading",
                permanent: true,
            },
            {
                source: "/listening",
                destination: "/ielts/listening",
                permanent: true,
            },
            {
                source: "/ielts-writing",
                destination: "/ielts/writing",
                permanent: true,
            },
            {
                source: "/ielts-speaking",
                destination: "/ielts/speaking",
                permanent: true,
            },
        ];
    },
    async headers() {
        const security = [
            { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
            { key: "X-Content-Type-Options", value: "nosniff" },
        ];
        const devNoCache =
            process.env.NODE_ENV === "development"
                ? [
                      {
                          key: "Cache-Control",
                          value: "no-store, no-cache, must-revalidate",
                      },
                      { key: "Pragma", value: "no-cache" },
                  ]
                : [];
        return [
            {
                source: "/:path*",
                headers: [...security, ...devNoCache],
            },
            // Not on the dev-only music player: 127.0.0.1 frames it from localhost.
            {
                source: "/((?!api/music-embed).*)",
                headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
            },
            // Files in public/ (images, sounds, chess engine): not asked for again on every visit.
            {
                source: "/:dir(audio|avatars|engines|ielts|images|portfolio|pwa|sounds)/:file(.*\\.[a-z0-9]+)",
                headers: [
                    { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" },
                ],
            },
        ];
    },
    images: {
        remotePatterns: [
            {
                protocol: "https",
                hostname: "engnovate.com",
                pathname: "/wp-content/uploads/**",
            },
            { protocol: "https", hostname: "img.freepik.com", pathname: "/**" },
            { protocol: "https", hostname: "images.unsplash.com", pathname: "/**" },
            {
                protocol: "https",
                hostname: "upload.wikimedia.org",
                pathname: "/**",
            },
            {
                protocol: "https",
                hostname: "suijm9clouobj.vcdn.cloud",
                pathname: "/**",
            },
            { protocol: "https", hostname: "assets.app.engoo.com", pathname: "/**" },
            {
                protocol: "https",
                hostname: "ichef.bbci.co.uk",
                pathname: "/**",
            },
            { protocol: "https", hostname: "i.scdn.co", pathname: "/**" },
            { protocol: "https", hostname: "mosaic.scdn.co", pathname: "/**" },
            { protocol: "https", hostname: "i.ytimg.com", pathname: "/**" },
            { protocol: "https", hostname: "img.youtube.com", pathname: "/**" },
        ],
    },
    experimental: {
        // Dev Watch Together: multipart uploads up to 20GB (see maxWatchDriveUploadBytes).
        // Middleware buffers the full body; exclude /api/watch-drive/upload from middleware matcher too.
        proxyClientMaxBodySize: "25gb",
        serverActions: { bodySizeLimit: "100mb" },
        optimizePackageImports: [
            "lucide-react",
            "date-fns",
            "date-fns-tz",
            "react-toastify",
            "@tiptap/react",
            "@tiptap/starter-kit",
            "@tiptap/pm",
        ],
    },
};
export default nextConfig;

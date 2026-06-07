"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
    buildReadAnyBookmarklet,
    buildTranslateBookmarklet,
    buildVocabBookmarklet,
} from "@/lib/bookmarklet-scripts";
import { getSiteUrl } from "@/lib/site-url";

export default function BookmarkletsPage() {
    const productionBase = getSiteUrl();
    const [base, setBase] = useState(productionBase);

    const vocabHref = useMemo(() => buildVocabBookmarklet(base), [base]);
    const translateHref = useMemo(() => buildTranslateBookmarklet(base), [base]);
    const readAnyHref = useMemo(() => buildReadAnyBookmarklet(base), [base]);

    return (
        <div className="mx-auto max-w-lg px-4 py-8">
            <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
                Browser bookmarklets
            </h1>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                <strong className="font-medium text-zinc-800 dark:text-zinc-200">
                    Translate / Save vocab:
                </strong>{" "}
                bôi đen một từ rồi bấm bookmark.{" "}
                <strong className="font-medium text-zinc-800 dark:text-zinc-200">
                    Read + Listen:
                </strong>{" "}
                mở trang bài báo bất kỳ → bấm bookmark (không cần bôi đen). Dùng{" "}
                <strong className="font-medium text-zinc-800 dark:text-zinc-200">
                    {productionBase}
                </strong>{" "}
                (không dùng localhost trừ khi dev).
            </p>

            <label className="mt-4 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Site URL
                <input
                    type="url"
                    value={base}
                    onChange={(e) => setBase(e.target.value.trim())}
                    className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800"
                />
            </label>

            <div className="mt-6 space-y-4">
                <BookmarkletCard
                    title="Read + Listen"
                    description="Trang báo đang mở → đọc sạch + nghe AI (highlight câu). Không cần bôi đen."
                    href={readAnyHref}
                />
                <BookmarkletCard
                    title="Translate"
                    description="Dịch chi tiết (context, nghĩa, ví dụ) — popup nhỏ."
                    href={translateHref}
                />
                <BookmarkletCard
                    title="Save to Vocab"
                    description="Giao diện Add vocab đầy đủ (nghĩa, sense, ví dụ RTE, gợi ý folder)."
                    href={vocabHref}
                />
            </div>

            <p className="mt-6 text-xs text-zinc-500 dark:text-zinc-400">
                Đăng nhập{" "}
                <Link href="/" className="underline">
                    Ken Workspace
                </Link>{" "}
                trước khi dùng trên trang khác (popup dùng session của site).
            </p>
        </div>
    );
}

function BookmarkletCard({
    title,
    description,
    href,
}: {
    title: string;
    description: string;
    href: string;
}) {
    return (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">{title}</p>
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{description}</p>
            <a
                href={href}
                draggable
                className="mt-3 inline-flex cursor-grab rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
                onClick={(e) => e.preventDefault()}
                onDragStart={(e) => {
                    e.dataTransfer.setData("text/uri-list", href);
                    e.dataTransfer.setData("text/plain", href);
                }}
            >
                Kéo vào Bookmarks bar
            </a>
        </div>
    );
}

export type SelectionAnchor = {
    x: number;
    top: number;
    bottom: number;
};

/** Viewport anchor from a text selection (handles empty / multi-line rects). */
export function getSelectionAnchor(range: Range): SelectionAnchor | null {
    const rects = Array.from(range.getClientRects()).filter(
        (r) => r.width > 0 || r.height > 0,
    );
    let rect = rects.length > 0 ? rects[rects.length - 1]! : range.getBoundingClientRect();

    if (rect.width === 0 && rect.height === 0) {
        const start = document.createRange();
        start.selectNodeContents(range.startContainer);
        start.setEnd(range.startContainer, range.startOffset);
        const end = document.createRange();
        end.setStart(range.endContainer, range.endOffset);
        end.setEnd(range.endContainer, range.endOffset);
        const a = start.getBoundingClientRect();
        const b = end.getBoundingClientRect();
        if (a.width > 0 || a.height > 0) rect = a;
        else if (b.width > 0 || b.height > 0) rect = b;
        else return null;
    }

    return {
        x: rect.left + rect.width / 2,
        top: rect.top,
        bottom: rect.bottom,
    };
}

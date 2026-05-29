/** Replace live form controls with static print markup before PDF capture. */

function replaceSelect(el: HTMLSelectElement) {
  const span = document.createElement("span");
  span.className = el.classList.contains("ielts-reading-tfng-select")
    ? "ielts-pdf-tfng-blank"
    : "ielts-pdf-letter-blank";
  span.textContent = el.value?.trim() || "—";
  el.replaceWith(span);
}

function replaceTextInput(el: HTMLInputElement | HTMLTextAreaElement) {
  const span = document.createElement("span");
  span.className = "ielts-pdf-fill-blank";
  span.textContent = el.value?.trim() || "\u00a0";
  el.replaceWith(span);
}

function rewriteMcqItem(item: HTMLElement) {
  const list = item.querySelector(".ielts-reading-option-list");
  if (!list || list.querySelector(".ielts-pdf-mcq-option")) return;

  const newList = document.createElement("ul");
  newList.className = "ielts-reading-option-list";

  list.querySelectorAll("li").forEach((li) => {
    const label = li.querySelector("label");
    const radio = li.querySelector<HTMLInputElement>(
      'input[type="radio"]',
    );
    const text = (label?.textContent ?? li.textContent ?? "").trim();
    const letterMatch = text.match(/^([A-D])\.\s*/i);
    const letter = radio?.value ?? letterMatch?.[1] ?? "?";
    const body = letterMatch
      ? text.slice(letterMatch[0].length).trim()
      : text.replace(/^[A-D]\.\s*/i, "").trim();

    const row = document.createElement("li");
    row.className = "ielts-pdf-mcq-option";

    const dot = document.createElement("span");
    dot.className = "ielts-pdf-mcq-radio";
    if (radio?.checked) dot.classList.add("is-selected");

    const textSpan = document.createElement("span");
    textSpan.className = "ielts-pdf-mcq-option-text";
    const strong = document.createElement("strong");
    strong.textContent = `${letter.toUpperCase()}.`;
    textSpan.append(strong, document.createTextNode(` ${body}`));

    row.append(dot, textSpan);
    newList.append(row);
  });

  list.replaceWith(newList);
}

export function sanitizeDomForPdfExport(root: HTMLElement) {
  root.querySelectorAll("select").forEach((el) => {
    if (el instanceof HTMLSelectElement) replaceSelect(el);
  });

  root.querySelectorAll("input").forEach((el) => {
    if (!(el instanceof HTMLInputElement)) return;
    const t = (el.type || "text").toLowerCase();
    if (t === "radio" || t === "checkbox" || t === "hidden") return;
    replaceTextInput(el);
  });

  root.querySelectorAll("textarea").forEach((el) => {
    if (el instanceof HTMLTextAreaElement) replaceTextInput(el);
  });

  root.querySelectorAll(".ielts-reading-mc-item").forEach((el) => {
    if (el instanceof HTMLElement) rewriteMcqItem(el);
  });

  root.querySelectorAll("label.flex").forEach((el) => {
    el.classList.remove("flex", "cursor-pointer", "items-start", "gap-2");
  });
}

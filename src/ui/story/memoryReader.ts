/**
 * Mảnh ký ức: phần chữ dùng chung (tiêu đề, các đoạn) cho Codex và hộp đọc nổi dùng ở màn kết quả.
 * Hộp đọc phủ lên trên mọi thứ, chạm nền tối hoặc nút đóng hoặc Escape để đóng.
 */
import "./story.css";
import { CAMP_ICONS } from "../camp/campIcons";
import { onLangChange, t } from "../i18n";
import { chapterName, escapeHtml } from "../runText";
import { memoryById, memoryParagraphs, memoryTitle } from "../storyText";

/** Thân chữ của một mảnh ký ức đã mở: dòng chương, tiêu đề, các đoạn (rỗng thì một dòng báo trang trống). */
export function memoryBodyHtml(id: string): string {
  const m = memoryById(id);
  if (!m) return "";
  const paras = memoryParagraphs(m);
  const body = paras.length > 0 ? paras.map((p) => `<p>${escapeHtml(p)}</p>`).join("") : `<p class="nst-mem-empty">${escapeHtml(t("codex.memEmpty"))}</p>`;
  return `<div class="nst-mem-kicker">${escapeHtml(t("stage.chapter", { n: m.chapter }))}, ${escapeHtml(chapterName(m.chapter))}</div>
    <div class="nst-mem-title">${escapeHtml(memoryTitle(m))}</div>
    <div class="nst-mem-text">${body}</div>`;
}

export interface MemoryReader {
  show(id: string): void;
  hide(): void;
  isOpen(): boolean;
  dispose(): void;
}

export function createMemoryReader(parent: HTMLElement): MemoryReader {
  const root = document.createElement("div");
  root.className = "nst-memread nst-camp-theme";
  root.setAttribute("role", "dialog");
  root.innerHTML = `<div class="nst-memread-box">
      <div class="nst-memread-head"><span class="nst-memread-seal">${CAMP_ICONS.memory}</span>
        <div class="nst-memread-headtext nst-camp-label"></div>
        <button type="button" class="nst-camp-close">${CAMP_ICONS.close}</button></div>
      <div class="nst-memread-body nst-camp-scroll"></div>
    </div>`;
  parent.appendChild(root);
  const label = root.querySelector(".nst-memread-headtext") as HTMLElement;
  const body = root.querySelector(".nst-memread-body") as HTMLElement;
  const closeBtn = root.querySelector(".nst-camp-close") as HTMLButtonElement;
  let current = "";

  const stop = (e: Event): void => e.stopPropagation();
  root.addEventListener("pointerdown", stop);
  root.addEventListener("pointerup", stop);
  root.addEventListener("wheel", stop, { passive: true });
  root.addEventListener("click", (e) => {
    e.stopPropagation();
    const el = e.target as HTMLElement;
    if (el === root || el.closest(".nst-camp-close")) hide();
  });

  function render(): void {
    label.textContent = t("result.memory");
    closeBtn.setAttribute("aria-label", t("memory.close"));
    body.innerHTML = memoryBodyHtml(current);
  }

  function hide(): void {
    if (!current) return;
    current = "";
    root.classList.remove("on");
  }

  const onKey = (e: KeyboardEvent): void => {
    if (!current || e.code !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    hide();
  };
  window.addEventListener("keydown", onKey, { capture: true });
  const offLang = onLangChange(() => {
    if (current) render();
  });

  return {
    show(id: string): void {
      if (!memoryById(id)) return;
      current = id;
      render();
      body.scrollTop = 0;
      root.classList.add("on");
    },
    hide,
    isOpen: () => current !== "",
    dispose(): void {
      offLang();
      window.removeEventListener("keydown", onKey, { capture: true });
      root.remove();
    },
  };
}

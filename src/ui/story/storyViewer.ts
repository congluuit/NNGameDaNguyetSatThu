/**
 * Trình xem tranh truyện: ảnh phủ kín màn hình lia chậm, dải chữ ở dưới có tiêu đề và trang chữ hiện dần
 * từng chữ. Chạm để hiện hết trang, chạm nữa sang trang kế, hết trang thì đóng. Nút "Bỏ qua" ở góc phải trên.
 * Ảnh chưa có (hay tải lỗi) thì chỉ còn nền mực tối với trăng đỏ mờ, chữ vẫn đọc được.
 * Panel không có trang nào (dữ liệu còn rỗng) thì bỏ qua ngay, không đánh dấu đã xem.
 * Phím: Enter, Space, mũi tên phải để sang trang; Escape để bỏ qua.
 */
import { playUi } from "../../audio/index";
import "./story.css";
import type { MetaApi } from "../../meta/types";
import { onLangChange, t } from "../i18n";
import { escapeHtml } from "../runText";
import { probeImage, storyImageUrl, storyPages, storyPanel, storyTitle } from "../storyText";

export interface StoryViewer {
  /**
   * Hiện một tranh truyện. replay true là xem lại từ Codex (không đánh dấu). Trả về Promise xong khi đóng.
   * Gọi khi đang hiện tranh khác thì xếp hàng sau.
   */
  play(id: string, opts?: { replay?: boolean }): Promise<void>;
  /** Tranh này có nội dung và chưa xem (nên tự hiện). */
  shouldShow(id: string): boolean;
  isOpen(): boolean;
  dispose(): void;
}

/** Thời gian hiện mỗi chữ, mili giây. */
const WORD_MS = 42;

export function createStoryViewer(parent: HTMLElement, meta: MetaApi): StoryViewer {
  const root = document.createElement("div");
  root.className = "nst-story nst-camp-theme";
  root.setAttribute("role", "dialog");
  root.innerHTML = `<div class="nst-story-bg"></div>
    <div class="nst-story-img"></div>
    <div class="nst-story-shade"></div>
    <button type="button" class="nst-story-skip"></button>
    <div class="nst-story-text">
      <div class="nst-story-title"></div>
      <div class="nst-story-page"></div>
      <div class="nst-story-foot"><span class="nst-story-dots"></span><span class="nst-story-hint"></span></div>
    </div>`;
  parent.appendChild(root);
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T;
  const img = q<HTMLElement>(".nst-story-img");
  const skip = q<HTMLButtonElement>(".nst-story-skip");
  const titleEl = q<HTMLElement>(".nst-story-title");
  const pageEl = q<HTMLElement>(".nst-story-page");
  const dots = q<HTMLElement>(".nst-story-dots");
  const hint = q<HTMLElement>(".nst-story-hint");

  let open = false;
  let panelId = "";
  let pages: string[] = [];
  let page = 0;
  let revealUntil = 0;
  let revealTimer = 0;
  let finish: (() => void) | null = null;
  let chain: Promise<void> = Promise.resolve();

  const stop = (e: Event): void => e.stopPropagation();
  root.addEventListener("pointerdown", stop);
  root.addEventListener("pointerup", stop);
  root.addEventListener("wheel", stop, { passive: true });
  root.addEventListener("contextmenu", (e) => e.preventDefault());
  root.addEventListener("click", (e) => {
    e.stopPropagation();
    if ((e.target as HTMLElement).closest(".nst-story-skip")) close();
    else advance();
  });

  function renderPage(): void {
    const p = storyPanel(panelId);
    setTitle(p ? storyTitle(p) : "");
    const text = pages[page] ?? "";
    const words = text.split(/(\s+)/);
    let html = "";
    let n = 0;
    for (const w of words) {
      if (/^\s+$/.test(w) || w === "") {
        html += w;
        continue;
      }
      html += `<span style="animation-delay:${n * WORD_MS}ms">${escapeHtml(w)}</span>`;
      n++;
    }
    pageEl.classList.remove("done");
    pageEl.innerHTML = html;
    revealUntil = performance.now() + n * WORD_MS + 320;
    window.clearTimeout(revealTimer);
    revealTimer = window.setTimeout(() => pageEl.classList.add("done"), n * WORD_MS + 320);
    let d = "";
    for (let i = 0; i < pages.length; i++) d += `<i class="${i === page ? "on" : i < page ? "past" : ""}"></i>`;
    dots.innerHTML = pages.length > 1 ? d : "";
    hint.textContent = t(page >= pages.length - 1 ? "story.tapEnd" : "story.tapNext");
    skip.textContent = t("story.skip");
  }

  function setTitle(s: string): void {
    if (titleEl.textContent !== s) titleEl.textContent = s;
  }

  function advance(): void {
    if (!open) return;
    if (performance.now() < revealUntil) {
      // Đang hiện chữ: hiện hết trang ngay.
      revealUntil = 0;
      window.clearTimeout(revealTimer);
      pageEl.classList.add("done");
      return;
    }
    if (page < pages.length - 1) {
      page++;
      playUi("pageTurn");
      renderPage();
    } else close();
  }

  function close(): void {
    if (!open) return;
    open = false;
    window.clearTimeout(revealTimer);
    root.classList.remove("on");
    if (root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    const f = finish;
    finish = null;
    f?.();
  }

  function show(id: string, replay: boolean): Promise<void> {
    const p = storyPanel(id);
    const list = p ? storyPages(p) : [];
    if (!p || list.length === 0) return Promise.resolve();
    if (!replay) meta.markSeen(id);
    panelId = id;
    pages = list;
    page = 0;
    open = true;
    // Ảnh: dò trước, có thì gắn và lia chậm, không thì để nền mực.
    img.style.backgroundImage = "";
    root.classList.remove("has-img");
    const url = storyImageUrl(p.image);
    void probeImage(url).then((ok) => {
      if (!ok || panelId !== id || !open) return;
      img.style.backgroundImage = `url("${url}")`;
      root.classList.add("has-img");
    });
    // Hướng lia đổi theo tranh để mỗi tranh chuyển động khác nhau một chút.
    const seed = Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0);
    root.style.setProperty("--pan-x", `${seed % 2 === 0 ? -2.5 : 2.5}%`);
    root.style.setProperty("--pan-y", `${seed % 3 === 0 ? 1.5 : -1.5}%`);
    renderPage();
    root.classList.remove("on");
    void root.offsetWidth;
    root.classList.add("on");
    return new Promise<void>((resolve) => {
      finish = resolve;
    });
  }

  const onKey = (e: KeyboardEvent): void => {
    if (!open) return;
    const next = e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Space" || e.code === "ArrowRight";
    if (!next && e.code !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.code === "Escape") close();
    else advance();
  };
  window.addEventListener("keydown", onKey, { capture: true });
  const offLang = onLangChange(() => {
    if (!open) return;
    const p = storyPanel(panelId);
    if (p) pages = storyPages(p);
    page = Math.min(page, Math.max(0, pages.length - 1));
    renderPage();
    pageEl.classList.add("done");
  });

  return {
    play(id, opts = {}): Promise<void> {
      const run = chain.then(() => show(id, opts.replay === true));
      chain = run.catch(() => undefined);
      return run;
    },
    shouldShow: (id) => {
      const p = storyPanel(id);
      return !!p && !meta.seen(id) && storyPages(p).length > 0;
    },
    isOpen: () => open,
    dispose(): void {
      close();
      offLang();
      window.removeEventListener("keydown", onKey, { capture: true });
      root.remove();
    },
  };
}

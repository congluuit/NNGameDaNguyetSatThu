/**
 * Nhân vật phụ ở trại lửa: ba nút tròn nhỏ có chân dung ở góc trái dưới (không che nhân vật giữa màn),
 * có chấm báo khi có thoại mới (thoại có after đã thắng mà chưa meta.seen("talk:" + id)).
 * Chạm mở hộp thoại ở đáy màn: chân dung, tên, vai trò, từng câu (nhân vật phụ hoặc Dạ Liêm), chạm để sang câu.
 * Hết thoại thì có nút mở màn chức năng của nhân vật (thợ rèn mở Trang bị, người giữ ấn mở Nguyệt Ấn,
 * thương nhân mở Rương). Không có thoại mới thì nói một câu vu vơ ngẫu nhiên.
 * Ảnh chân dung: public/assets/story/<portrait>, chưa có thì chữ cái đầu trong khung ấn. Câu của Dạ Liêm dùng
 * public/assets/ui/hero_avatar.webp, chưa có thì dấu ấn. Các ảnh này kết xuất từ chính model 3D trong game
 * (src/render/dev/portraitShot.html).
 */
import "./npc.css";
import { NPC_LIST, NPCS } from "../../data/story";
import type { DialogueDef, NpcDef, NpcId } from "../../data/story";
import type { MetaApi } from "../../meta/types";
import { onLangChange, t } from "../i18n";
import { escapeHtml } from "../runText";
import { dialogueLines, dialoguesOf, heroAvatarUrl, imageKnown, initialOf, npcIdleLines, npcName, npcRole, probeImage, storyImageUrl } from "../storyText";
import { CAMP_ICONS } from "./campIcons";

export type NpcScreen = NpcDef["screen"];

export interface CampNpcs {
  /** Vẽ lại chấm báo, tên (gọi khi meta đổi, đổi ngôn ngữ). */
  refresh(): void;
  openTalk(id: NpcId): void;
  closeTalk(): void;
  isTalking(): boolean;
  dispose(): void;
}

export interface CampNpcDeps {
  meta: MetaApi;
  /** Chỗ gắn hàng nút (vỏ trại, ẩn khi mở màn phủ). */
  row: HTMLElement;
  /** Chỗ gắn hộp thoại (gốc trại lửa). */
  overlay: HTMLElement;
  /** Bấm nút chức năng cuối thoại. */
  openScreen(screen: NpcScreen): void;
  /** Hộp thoại mở hoặc đóng (vỏ ẩn hoặc hiện các nút trại). */
  onTalk(open: boolean): void;
}

const TALK_KEY = (d: DialogueDef): string => `talk:${d.id}`;
const WORD_MS = 34;

/** Thoại đã mở mà chưa xem, cũ nhất trước (thứ tự trong DIALOGUES). Thoại không có câu nào thì bỏ qua. */
export function pendingDialogue(meta: MetaApi, npc: NpcId): DialogueDef | undefined {
  return dialoguesOf(npc).find(
    (d) => (d.after === "" || (meta.stageRecord(d.after)?.clears ?? 0) > 0) && !meta.seen(TALK_KEY(d)) && dialogueLines(d).length > 0,
  );
}

export function createCampNpcs(deps: CampNpcDeps): CampNpcs {
  const { meta } = deps;
  deps.row.innerHTML = NPC_LIST.map(
    (n) => `<button type="button" class="nst-npc" data-npc="${n.id}"><span class="nst-npc-face"></span><span class="nst-npc-name"></span><i class="nst-camp-dot"></i></button>`,
  ).join("");

  const talk = document.createElement("div");
  talk.className = "nst-talk";
  talk.setAttribute("role", "dialog");
  talk.innerHTML = `<div class="nst-talk-box">
      <span class="nst-talk-face"></span>
      <div class="nst-talk-main">
        <div class="nst-talk-who"><b></b><small></small></div>
        <div class="nst-talk-line"></div>
        <div class="nst-talk-foot"><span class="nst-talk-hint"></span><span class="nst-talk-acts"></span></div>
      </div>
      <button type="button" class="nst-camp-close nst-talk-x">${CAMP_ICONS.close}</button>
    </div>`;
  deps.overlay.appendChild(talk);
  const q = <T extends HTMLElement>(sel: string): T => talk.querySelector(sel) as T;
  const box = q<HTMLElement>(".nst-talk-box");
  const face = q<HTMLElement>(".nst-talk-face");
  const whoName = q<HTMLElement>(".nst-talk-who b");
  const whoRole = q<HTMLElement>(".nst-talk-who small");
  const lineEl = q<HTMLElement>(".nst-talk-line");
  const hint = q<HTMLElement>(".nst-talk-hint");
  const acts = q<HTMLElement>(".nst-talk-acts");
  const xBtn = q<HTMLButtonElement>(".nst-talk-x");

  let npc: NpcId | null = null;
  let dlg: DialogueDef | null = null;
  let lines: { who: "npc" | "hero"; text: string }[] = [];
  let idx = 0;
  let revealUntil = 0;
  let timer = 0;

  /** Chân dung: ảnh nếu có, không thì chữ cái đầu. Lần đầu dò ảnh rồi vẽ lại. */
  function faceHtml(id: NpcId): string {
    const def = NPCS[id];
    const url = storyImageUrl(def.portrait);
    const ok = imageKnown(url);
    if (ok === true) return `<img src="${url}" alt="" draggable="false">`;
    if (ok === undefined)
      void probeImage(url).then((found) => {
        if (found) {
          renderRow();
          if (npc === id) renderLine(false);
        }
      });
    return `<b>${escapeHtml(initialOf(npcName(id)))}</b>`;
  }

  /** Chân dung Dạ Liêm: ảnh đại diện nếu có, không thì dấu ấn. */
  function heroFaceHtml(): string {
    const url = heroAvatarUrl();
    const ok = imageKnown(url);
    if (ok === true) return `<img src="${url}" alt="" draggable="false">`;
    if (ok === undefined)
      void probeImage(url).then((found) => {
        if (found && npc) renderLine(false);
      });
    return CAMP_ICONS.sigil;
  }

  function renderRow(): void {
    for (const n of NPC_LIST) {
      const b = deps.row.querySelector<HTMLElement>(`[data-npc="${n.id}"]`);
      if (!b) continue;
      const name = npcName(n.id);
      const fEl = b.querySelector(".nst-npc-face") as HTMLElement;
      const html = faceHtml(n.id);
      if (fEl.innerHTML !== html) fEl.innerHTML = html;
      const label = b.querySelector(".nst-npc-name") as HTMLElement;
      if (label.textContent !== name) label.textContent = name;
      const fresh = !!pendingDialogue(meta, n.id);
      b.querySelector(".nst-camp-dot")?.classList.toggle("on", fresh);
      b.classList.toggle("fresh", fresh);
      b.setAttribute("aria-label", fresh ? `${name}, ${t("talk.new")}` : name);
    }
  }

  function renderLine(animate = true): void {
    if (!npc) return;
    const l = lines[idx];
    const hero = l?.who === "hero";
    box.classList.toggle("hero", hero);
    const faceInner = hero ? heroFaceHtml() : faceHtml(npc);
    if (face.innerHTML !== faceInner) face.innerHTML = faceInner;
    face.classList.toggle("hero", hero);
    whoName.textContent = hero ? t("talk.hero") : npcName(npc);
    whoRole.textContent = hero ? "" : npcRole(npc);
    const words = (l?.text ?? "").split(/(\s+)/);
    let html = "";
    let n = 0;
    for (const w of words) {
      if (w === "" || /^\s+$/.test(w)) html += w;
      else html += `<span style="animation-delay:${n++ * WORD_MS}ms">${escapeHtml(w)}</span>`;
    }
    lineEl.innerHTML = html;
    window.clearTimeout(timer);
    if (animate) {
      lineEl.classList.remove("done");
      revealUntil = performance.now() + n * WORD_MS + 260;
      timer = window.setTimeout(() => lineEl.classList.add("done"), n * WORD_MS + 260);
    } else {
      lineEl.classList.add("done");
      revealUntil = 0;
    }
    const last = idx >= lines.length - 1;
    if (last && dlg && !meta.seen(TALK_KEY(dlg))) {
      meta.markSeen(TALK_KEY(dlg));
      renderRow();
    }
    hint.textContent = last ? "" : t("talk.next");
    xBtn.setAttribute("aria-label", t("talk.close"));
    acts.innerHTML = last
      ? `<button type="button" class="nst-camp-btn ghost small" data-act="close">${escapeHtml(t("talk.close"))}</button>
         <button type="button" class="nst-camp-btn small" data-act="open">${escapeHtml(t(`talk.open.${NPCS[npc].screen}`))}</button>`
      : "";
    talk.classList.toggle("last", last);
  }

  function openTalk(id: NpcId): void {
    const def = NPCS[id];
    if (!def) return;
    npc = id;
    dlg = pendingDialogue(meta, id) ?? null;
    if (dlg) lines = dialogueLines(dlg);
    else {
      const idle = npcIdleLines(id);
      const text = idle.length > 0 ? (idle[Math.floor(Math.random() * idle.length)] ?? "") : t("talk.silent", { name: npcName(id) });
      lines = [{ who: "npc", text }];
    }
    idx = 0;
    renderLine();
    talk.classList.add("on");
    deps.onTalk(true);
  }

  function closeTalk(): void {
    if (!npc) return;
    npc = null;
    dlg = null;
    window.clearTimeout(timer);
    talk.classList.remove("on", "last");
    if (talk.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    deps.onTalk(false);
  }

  function advance(): void {
    if (performance.now() < revealUntil) {
      revealUntil = 0;
      window.clearTimeout(timer);
      lineEl.classList.add("done");
      return;
    }
    if (idx < lines.length - 1) {
      idx++;
      renderLine();
    }
  }

  deps.row.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-npc]");
    if (!b?.dataset.npc) return;
    e.stopPropagation();
    b.blur();
    openTalk(b.dataset.npc as NpcId);
  });
  const stop = (e: Event): void => e.stopPropagation();
  talk.addEventListener("pointerdown", stop);
  talk.addEventListener("pointerup", stop);
  talk.addEventListener("click", (e) => {
    e.stopPropagation();
    const el = e.target as HTMLElement;
    if (el.closest(".nst-talk-x")) {
      closeTalk();
      return;
    }
    const act = el.closest<HTMLElement>("[data-act]")?.dataset.act;
    if (act === "close") {
      closeTalk();
      return;
    }
    if (act === "open" && npc) {
      const screen = NPCS[npc].screen;
      closeTalk();
      deps.openScreen(screen);
      return;
    }
    advance();
  });
  const offLang = onLangChange(() => {
    renderRow();
    if (npc) {
      // Đổi ngôn ngữ giữa chừng: lấy lại câu theo ngôn ngữ mới, giữ vị trí.
      if (dlg) lines = dialogueLines(dlg);
      idx = Math.min(idx, Math.max(0, lines.length - 1));
      renderLine(false);
    }
  });

  renderRow();
  // Dò sẵn ảnh đại diện Dạ Liêm để câu đầu tiên của anh đã có ảnh.
  void probeImage(heroAvatarUrl());
  return {
    refresh: renderRow,
    openTalk,
    closeTalk,
    isTalking: () => npc !== null,
    dispose(): void {
      offLang();
      window.clearTimeout(timer);
      talk.remove();
      deps.row.innerHTML = "";
    },
  };
}

/**
 * Màn chọn ải: hàng nút chương ở tiêu đề (chạm để chuyển, hoặc vuốt ngang trên cột trái), tên chương và câu dẫn,
 * chương chưa mở hiện khóa kèm điều kiện. Các stage là nút tròn nối nhau theo đường đi (cuộn ngang được),
 * mỗi stage ba dấu trăng theo sao đã đạt, khóa nếu chưa mở. Chọn stage thì bên phải hiện chi tiết:
 * tên, kỷ lục, Chapter Traits, ba điều kiện sao, bậc rơi đồ viết bằng lời, nút "Xuất chinh".
 * Dưới bên trái là thanh quà mốc sao (3, 6, 9): đủ sao thì bấm nhận, đã nhận thì đánh dấu.
 * Mặc định mở chương có ải mới nhất đã mở. Bấm "Xuất chinh" lần đầu ở một chương thì chiếu tranh mở chương
 * (ch<N>Intro) rồi mới vào lượt chơi.
 * Vừa 667x375 không cuộn dọc cả trang. Chỉ gọi MetaApi, vẽ lại khi meta đổi hoặc đổi ngôn ngữ.
 */
import "./stages.css";
import { CHAPTERS, chapterOfStage } from "../../data/chapters";
import type { ChapterDef, StarMilestone } from "../../data/chapters";
import { STAGES } from "../../data/stages";
import type { MetaFail } from "../../meta/types";
import type { StoryViewer } from "../story/storyViewer";
import { onLangChange, t } from "../i18n";
import { CRESCENT_SVG } from "../icons";
import { chapterBlurb, chapterName, escapeHtml, formatTicks, groupNumber, rarityName, stageName, starText, traitDesc, traitName } from "../runText";
import { CAMP_ICONS } from "./campIcons";
import { createScreenFrame, setText } from "./screenFrame";
import type { Toast } from "./toast";
import type { CampScreen, CampScreenDeps } from "./types";

/** Ba trăng khuyết nhỏ: đã đạt thì đỏ. */
export function moonsHtml(stars: readonly boolean[] | undefined, count = 3): string {
  let html = "";
  for (let i = 0; i < count; i++) html += `<span class="${stars?.[i] ? "on" : ""}">${CRESCENT_SVG}</span>`;
  return `<span class="nst-camp-moons">${html}</span>`;
}

/** Viên thuốc nhỏ có biểu tượng tài nguyên và số. */
export function costHtml(kind: "gold" | "crystal" | "shard", n: number): string {
  return `<span class="nst-camp-cost ${kind}">${CAMP_ICONS[kind]}${groupNumber(n)}</span>`;
}

export function failText(reason: MetaFail): string {
  return t(`fail.${reason}`);
}

/** Mọi stage theo thứ tự chơi (qua chương). */
const STAGE_ORDER: string[] = CHAPTERS.flatMap((c) => c.stages);

/** Stage phải qua để mở stage này ("" nếu là stage đầu tiên). */
export function prevStageOf(id: string): string {
  const i = STAGE_ORDER.indexOf(id);
  return i > 0 ? (STAGE_ORDER[i - 1] ?? "") : "";
}

export function createStageScreen(deps: CampScreenDeps, toast: Toast, story?: StoryViewer): CampScreen {
  const { ctx } = deps;
  const meta = ctx.meta;
  const f = createScreenFrame(deps.host, "nst-st", () => deps.requestClose());
  f.body.innerHTML = `<div class="nst-st-left">
      <div class="nst-camp-card nst-st-map"><div class="nst-st-path nst-camp-scroll"></div><div class="nst-st-blurb"></div><div class="nst-st-chlock"></div></div>
      <div class="nst-camp-card nst-st-ms"></div>
    </div>
    <div class="nst-camp-card nst-st-detail">
      <div class="nst-st-info nst-camp-scroll"></div>
      <button type="button" class="nst-camp-btn nst-st-go"></button>
    </div>`;
  const q = <T extends HTMLElement>(sel: string): T => f.body.querySelector(sel) as T;
  const path = q<HTMLElement>(".nst-st-path");
  const blurb = q<HTMLElement>(".nst-st-blurb");
  const ms = q<HTMLElement>(".nst-st-ms");
  const info = q<HTMLElement>(".nst-st-info");
  const go = q<HTMLButtonElement>(".nst-st-go");
  const left = q<HTMLElement>(".nst-st-left");
  const map = q<HTMLElement>(".nst-st-map");
  const chLock = q<HTMLElement>(".nst-st-chlock");

  let chapterIdx = 0;
  let selected = "";
  let msSel = 0;
  const cache = new Map<HTMLElement, string>();
  const setHtml = (el: HTMLElement, html: string): void => {
    if (cache.get(el) === html) return;
    cache.set(el, html);
    el.innerHTML = html;
  };

  const chapter = (): ChapterDef => CHAPTERS[chapterIdx] ?? CHAPTERS[0]!;
  const chapterOpen = (ch: ChapterDef): boolean => ch.stages.length > 0 && meta.stageUnlocked(ch.stages[0]!);

  /** Chương có ải mới nhất đã mở. */
  function latestChapter(): number {
    let idx = 0;
    CHAPTERS.forEach((c, i) => {
      if (chapterOpen(c)) idx = i;
    });
    return idx;
  }

  function setChapter(idx: number, dir = 0): void {
    const n = Math.max(0, Math.min(CHAPTERS.length - 1, idx));
    if (n === chapterIdx) return;
    chapterIdx = n;
    const ch = chapter();
    selected = defaultStage(ch);
    msSel = defaultMilestone(ch);
    render();
    if (dir !== 0) {
      map.classList.remove("slide-l", "slide-r");
      void map.offsetWidth;
      map.classList.add(dir > 0 ? "slide-l" : "slide-r");
    }
    path.scrollLeft = 0;
    info.scrollTop = 0;
  }

  /** Stage nên chọn sẵn: stage mở xa nhất chưa đủ ba sao, không có thì stage mở cuối cùng. */
  function defaultStage(ch: ChapterDef): string {
    const open = ch.stages.filter((id) => meta.stageUnlocked(id));
    const notFull = open.find((id) => {
      const st = meta.stageRecord(id)?.stars ?? [];
      return !(st.length >= 3 && st.every(Boolean));
    });
    return notFull ?? open[open.length - 1] ?? ch.stages[0] ?? "";
  }

  /** Mốc nên chọn sẵn: mốc đủ sao chưa nhận, không có thì mốc đầu chưa nhận, không nữa thì mốc cuối. */
  function defaultMilestone(ch: ChapterDef): number {
    const have = meta.chapterStars(ch.id);
    const claimable = ch.milestones.findIndex((m) => have >= m.stars && !meta.milestoneClaimed(ch.id, m.stars));
    if (claimable >= 0) return claimable;
    const next = ch.milestones.findIndex((m) => !meta.milestoneClaimed(ch.id, m.stars));
    return next >= 0 ? next : Math.max(0, ch.milestones.length - 1);
  }

  function render(): void {
    const ch = chapter();
    setText(f.kicker, t("stage.chapter", { n: ch.id }));
    setText(f.title, chapterName(ch.id));
    f.close.setAttribute("aria-label", t("set.back"));
    setText(blurb, chapterBlurb(ch.id));
    renderChapters();
    const open = chapterOpen(ch);
    map.classList.toggle("locked", !open);
    setHtml(
      chLock,
      open
        ? ""
        : `<span class="nst-st-chlock-icon">${CAMP_ICONS.lock}</span><b>${escapeHtml(t("stage.chapterLocked", { n: ch.id }))}</b><span>${escapeHtml(
            t("stage.chapterNeed", { stage: prevStageOf(ch.stages[0] ?? "") }),
          )}</span>`,
    );

    // Đường đi các stage.
    let html = "";
    ch.stages.forEach((id, i) => {
      const open = meta.stageUnlocked(id);
      const rec = meta.stageRecord(id);
      const cls = `nst-st-node${open ? "" : " locked"}${id === selected ? " on" : ""}${rec && rec.clears > 0 ? " cleared" : ""}`;
      if (i > 0) html += `<i class="nst-st-link${open ? " open" : ""}"></i>`;
      const label = id.replace(/^\d+-/, "");
      html += `<button type="button" class="${cls}" data-stage="${id}" aria-label="${escapeHtml(stageName(id))}">
        <span class="nst-st-disc">${open ? `<b>${escapeHtml(label)}</b><small>${escapeHtml(id)}</small>` : CAMP_ICONS.lock}</span>
        ${moonsHtml(rec?.stars)}</button>`;
    });
    setHtml(path, html);

    renderDetail();
    renderMilestones(ch);
  }

  /** Hàng nút chương ở tiêu đề: số chương, chương khóa có ổ khóa nhỏ, chương đang xem tô đỏ. */
  function renderChapters(): void {
    let html = `<div class="nst-st-chs" role="tablist">`;
    CHAPTERS.forEach((c, i) => {
      const open = chapterOpen(c);
      const label = t("stage.chapterShort", { n: c.id });
      html += `<button type="button" role="tab" class="nst-st-ch${i === chapterIdx ? " on" : ""}${open ? "" : " locked"}" data-ch="${i}"
        aria-label="${escapeHtml(open ? `${label}, ${chapterName(c.id)}` : t("stage.chapterLocked", { n: c.id }))}" aria-selected="${i === chapterIdx}">
        <b>${c.id}</b>${open ? "" : `<i>${CAMP_ICONS.lock}</i>`}</button>`;
    });
    setHtml(f.headExtra, html + `</div>`);
  }

  function renderDetail(): void {
    const stage = STAGES[selected];
    if (!stage) {
      setHtml(info, "");
      return;
    }
    const open = meta.stageUnlocked(selected);
    const rec = meta.stageRecord(selected);
    let html = `<div class="nst-st-name">${escapeHtml(stageName(selected))}</div>`;
    if (!open) {
      const prev = prevStageOf(selected);
      html += `<div class="nst-st-lock">${CAMP_ICONS.lock}<span>${escapeHtml(t("stage.lockedHint", { prev }))}</span></div>`;
    } else {
      const best = rec && rec.bestTicks > 0 ? formatTicks(rec.bestTicks) : "";
      html += `<div class="nst-st-rec">${CAMP_ICONS.hourglass}<span>${t("stage.record")}</span><b>${best || t("stage.noRecord")}</b>`;
      if (rec && rec.clears > 0) html += `<em>${t("stage.clears", { n: rec.clears })}</em>`;
      html += `</div>`;
    }
    html += `<div class="nst-st-sec">${t("stage.traits")}</div>`;
    for (const id of stage.traits) html += `<div class="nst-st-trait"><b>${escapeHtml(traitName(id))}</b> ${escapeHtml(traitDesc(id))}</div>`;
    html += `<div class="nst-st-sec">${t("stage.stars")}</div>`;
    stage.stars.forEach((c, i) => {
      const on = rec?.stars[i] === true;
      html += `<div class="nst-st-star${on ? " on" : ""}"><span class="nst-camp-moons"><span class="${on ? "on" : ""}">${CRESCENT_SVG}</span></span>${escapeHtml(starText(c))}</div>`;
    });
    const tier = Math.max(0, Math.min(3, stage.dropTier));
    html += `<div class="nst-st-sec">${t("stage.drop")}</div><div class="nst-st-drop">${escapeHtml(t(`stage.drop${tier}`))}</div>`;
    setHtml(info, html);
    setText(go, open ? t("stage.go") : t("stage.locked"));
    go.disabled = !open;
    go.classList.toggle("off", !open);
  }

  function rewardLine(m: StarMilestone): string {
    let html = "";
    if (m.gold) html += costHtml("gold", m.gold);
    if (m.crystal) html += costHtml("crystal", m.crystal);
    if (m.shard) html += costHtml("shard", m.shard);
    if (m.item) html += `<span class="nst-st-msitem nst-camp-rar-${m.item} nst-camp-rar-text">${escapeHtml(t("stage.item", { rarity: rarityName(m.item) }))}</span>`;
    return html;
  }

  function renderMilestones(ch: ChapterDef): void {
    const total = ch.stages.length * 3;
    const have = meta.chapterStars(ch.id);
    const max = Math.max(1, ch.milestones[ch.milestones.length - 1]?.stars ?? total);
    let nodes = "";
    ch.milestones.forEach((m, i) => {
      const claimed = meta.milestoneClaimed(ch.id, m.stars);
      const ready = !claimed && have >= m.stars;
      const cls = `nst-st-msnode${claimed ? " claimed" : ""}${ready ? " ready" : ""}${i === msSel ? " on" : ""}`;
      nodes += `<button type="button" class="${cls}" data-ms="${i}" style="left:${(m.stars / max) * 100}%">
        <span class="nst-st-msdisc">${claimed ? CAMP_ICONS.check : CAMP_ICONS.chest}</span><b>${m.stars}</b></button>`;
    });
    const sel = ch.milestones[msSel];
    let foot = "";
    if (sel) {
      const claimed = meta.milestoneClaimed(ch.id, sel.stars);
      const ready = !claimed && have >= sel.stars;
      foot = `<div class="nst-st-msinfo"><span class="nst-st-mstitle">${t("stage.milestone", { n: sel.stars })}</span><span class="nst-st-msrew">${rewardLine(sel)}</span></div>`;
      if (claimed) foot += `<span class="nst-st-msdone">${CAMP_ICONS.check}${t("stage.claimed")}</span>`;
      else if (ready) foot += `<button type="button" class="nst-camp-btn small nst-st-claim" data-claim="${sel.stars}">${t("stage.claim")}</button>`;
      else foot += `<span class="nst-st-msneed">${t("stage.need", { n: sel.stars - have })}</span>`;
    }
    setHtml(
      ms,
      `<div class="nst-st-mshead"><span class="nst-camp-label">${t("stage.milestones")}</span>
        <span class="nst-st-mscount"><span class="nst-camp-moons"><span class="on">${CRESCENT_SVG}</span></span><b>${have}</b> / ${total}</span></div>
      <div class="nst-st-mstrack"><i class="nst-st-msbar"><i style="width:${Math.min(100, (have / max) * 100)}%"></i></i>${nodes}</div>
      <div class="nst-st-msfoot">${foot}</div>`,
    );
  }

  // ---- thao tác ----
  path.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-stage]");
    if (!b?.dataset.stage) return;
    selected = b.dataset.stage;
    render();
  });
  ms.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const claim = el.closest<HTMLElement>("[data-claim]");
    if (claim) {
      const stars = Number(claim.dataset.claim);
      const r = meta.claimMilestone(chapter().id, stars);
      if (r.ok) toast.show(t("stage.claimedToast", { n: stars }));
      else toast.show(failText(r.reason), true);
      render();
      return;
    }
    const node = el.closest<HTMLElement>("[data-ms]");
    if (node) {
      msSel = Number(node.dataset.ms);
      renderMilestones(chapter());
    }
  });
  go.addEventListener("click", () => {
    if (!STAGES[selected] || !meta.stageUnlocked(selected)) return;
    const id = selected;
    deps.requestClose();
    // Lần đầu xuất chinh ở một chương: chiếu tranh mở chương trước (không có nội dung thì đi thẳng).
    const intro = `ch${chapterOfStage(id)?.id ?? 0}Intro`;
    if (story?.shouldShow(intro)) void story.play(intro).then(() => ctx.actions.startRun(id));
    else ctx.actions.startRun(id);
  });

  // Chuyển chương: chạm nút ở tiêu đề, hoặc vuốt ngang trên cột trái.
  f.headExtra.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-ch]");
    if (!b) return;
    const idx = Number(b.dataset.ch);
    setChapter(idx, idx - chapterIdx);
  });
  let swipe: { id: number; x: number; y: number } | null = null;
  let swallowClick = false;
  left.addEventListener("pointerdown", (e) => {
    // Đường đi đang cuộn ngang được thì để nó cuộn, không coi là vuốt chương.
    if ((e.target as HTMLElement).closest(".nst-st-path") && path.scrollWidth > path.clientWidth + 2) return;
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  left.addEventListener("pointerup", (e) => {
    if (!swipe || swipe.id !== e.pointerId) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    swallowClick = true;
    window.setTimeout(() => (swallowClick = false), 0);
    setChapter(chapterIdx + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
  });
  left.addEventListener("pointercancel", () => (swipe = null));
  left.addEventListener(
    "click",
    (e) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.stopPropagation();
      e.preventDefault();
    },
    { capture: true },
  );

  const offs = [
    meta.onChange(() => {
      if (f.isOpen()) render();
    }),
    onLangChange(() => {
      if (f.isOpen()) render();
    }),
  ];

  return {
    open(): void {
      chapterIdx = latestChapter();
      const ch = chapter();
      if (!selected || !ch.stages.includes(selected) || !meta.stageUnlocked(selected)) selected = defaultStage(ch);
      msSel = defaultMilestone(ch);
      render();
      f.setOpen(true);
      // Cuộn đường đi tới stage đang chọn.
      path.querySelector<HTMLElement>(".nst-st-node.on")?.scrollIntoView({ block: "nearest", inline: "center" });
      info.scrollTop = 0;
    },
    close: () => f.setOpen(false),
    isOpen: () => f.isOpen(),
    dispose(): void {
      for (const off of offs) off();
      f.root.remove();
    },
  };
}

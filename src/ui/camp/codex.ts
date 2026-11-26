/**
 * Màn Codex của trại lửa, ba thẻ chọn ở hàng tiêu đề:
 *   Quái: lưới theo chương, con chưa gặp là bóng đen "???", chạm để xem tên, hạng, số đã hạ, mô tả, mẹo.
 *   Trang bị: mọi loại đồ, loại chưa từng có thì mờ, đã có thì viền theo độ hiếm cao nhất từng cầm.
 *   Ký ức: mảnh đã mở đọc được, mảnh chưa mở hiện khóa và nguồn rơi. Trên cùng là hàng tranh truyện đã xem để xem lại.
 * Trái là danh sách cuộn, phải là thẻ chi tiết. Chỉ đọc MetaApi, vẽ lại khi meta.onChange hoặc đổi ngôn ngữ.
 * Ảnh quái: thử public/assets/codex/<archetype>.webp, chưa có thì vẽ chữ cái đầu trong khung ấn.
 */
import "./codex.css";
import { CHAPTERS } from "../../data/chapters";
import { CODEX_ENEMIES, CODEX_ENEMY, CODEX_TUNING } from "../../data/codex";
import type { CodexEnemy } from "../../data/codex";
import { EQUIP_LIST, EQUIPS, RARITIES } from "../../data/equipment";
import type { EquipDef, Rarity } from "../../data/equipment";
import { MEMORY_LIST } from "../../data/memories";
import { STORY_PANELS } from "../../data/story";
import { onLangChange, t, tData } from "../i18n";
import { chapterName, escapeHtml, groupNumber, rarityName, slotName, statName } from "../runText";
import { memoryBodyHtml } from "../story/memoryReader";
import type { StoryViewer } from "../story/storyViewer";
import { codexImageUrl, enemyDesc, enemyLabel, enemyTip, imageKnown, initialOf, memoryById, memoryTitle, probeImage, storyHasContent, storyTitle } from "../storyText";
import { itemArtHtml } from "./art";
import { CAMP_ICONS, SLOT_ICONS } from "./campIcons";
import { createScreenFrame, setText } from "./screenFrame";
import type { CampScreen, CampScreenDeps } from "./types";

type Tab = "enemy" | "item" | "memory";
const TABS: readonly Tab[] = ["enemy", "item", "memory"];

/** Số con cần hạ để mở mẹo: quái thường theo CODEX_TUNING, tinh anh và boss một lần. */
export function tipNeed(e: CodexEnemy): number {
  return e.rank === "normal" ? CODEX_TUNING.tipKills : 1;
}

function equipName(d: EquipDef): string {
  return tData("equip", d.id, "name", d.name);
}
function equipFlavor(d: EquipDef): string {
  return tData("equip", d.id, "flavor", d.flavor);
}

export function createCodexScreen(deps: CampScreenDeps, story: StoryViewer): CampScreen {
  const meta = deps.ctx.meta;
  const f = createScreenFrame(deps.host, "nst-cx", () => deps.requestClose());
  f.body.innerHTML = `<div class="nst-camp-card nst-cx-list nst-camp-scroll"></div><div class="nst-camp-card nst-cx-detail nst-camp-scroll"></div>`;
  const list = f.body.querySelector(".nst-cx-list") as HTMLElement;
  const detail = f.body.querySelector(".nst-cx-detail") as HTMLElement;

  let tab: Tab = "enemy";
  const sel: Record<Tab, string> = { enemy: "", item: "", memory: "" };
  const cache = new Map<HTMLElement, string>();
  const setHtml = (el: HTMLElement, html: string): void => {
    if (cache.get(el) === html) return;
    cache.set(el, html);
    el.innerHTML = html;
  };

  // ---- chân dung quái ----
  let probeQueued = false;
  function portraitHtml(e: CodexEnemy, known: boolean, big = false): string {
    const cls = `nst-cx-face rank-${e.rank}${known ? "" : " unknown"}${big ? " big" : ""}`;
    if (!known) return `<span class="${cls}">${CAMP_ICONS.beast}</span>`;
    const url = codexImageUrl(e.id);
    const ok = imageKnown(url);
    if (ok === true) return `<span class="${cls} img"><img src="${url}" alt="" draggable="false"></span>`;
    if (ok === undefined && !probeQueued) {
      probeQueued = true;
      queueMicrotask(() => {
        probeQueued = false;
        const urls = CODEX_ENEMIES.filter((x) => meta.enemyKills(x.id) > 0).map((x) => codexImageUrl(x.id));
        void Promise.all(urls.map(probeImage)).then((res) => {
          if (res.some(Boolean) && f.isOpen()) render();
        });
      });
    }
    return `<span class="${cls}"><b>${escapeHtml(initialOf(enemyLabel(e.id)))}</b></span>`;
  }

  // ---- thẻ Quái ----
  function enemyList(): string {
    let html = "";
    for (const ch of CHAPTERS) {
      const rows = CODEX_ENEMIES.filter((e) => e.chapter === ch.id);
      if (rows.length === 0) continue;
      html += `<div class="nst-cx-sec">${escapeHtml(t("stage.chapter", { n: ch.id }))}, ${escapeHtml(chapterName(ch.id))}</div><div class="nst-cx-grid">`;
      for (const e of rows) {
        const kills = meta.enemyKills(e.id);
        const known = kills > 0;
        html += `<button type="button" class="nst-cx-tile${known ? "" : " unknown"}${sel.enemy === e.id ? " on" : ""}" data-id="${e.id}">
          ${portraitHtml(e, known)}<span class="nst-cx-tname">${escapeHtml(known ? enemyLabel(e.id) : t("codex.unknown"))}</span>
          <small>${known ? escapeHtml(groupNumber(kills)) : ""}</small></button>`;
      }
      html += `</div>`;
    }
    return html;
  }

  function enemyDetail(): string {
    const e = CODEX_ENEMY[sel.enemy];
    if (!e) return `<div class="nst-cx-hint">${escapeHtml(t("codex.pickHint"))}</div>`;
    const kills = meta.enemyKills(e.id);
    const known = kills > 0;
    let html = `<div class="nst-cx-dhead">${portraitHtml(e, known, true)}<div class="nst-cx-dtitle">
      <div class="nst-cx-dname">${escapeHtml(known ? enemyLabel(e.id) : t("codex.unknown"))}</div>
      <div class="nst-cx-dmeta"><span class="nst-cx-rank rank-${e.rank}">${escapeHtml(t(`codex.rank.${e.rank}`))}</span>`;
    if (known) html += `<span class="nst-cx-kills">${CAMP_ICONS.power}${escapeHtml(t("codex.kills", { n: groupNumber(kills) }))}</span>`;
    html += `</div></div></div>`;
    if (!known) return html + `<div class="nst-cx-text muted">${escapeHtml(t("codex.unseen"))}</div>`;
    const desc = enemyDesc(e.id);
    html += `<div class="nst-cx-text${desc ? "" : " muted"}">${escapeHtml(desc || t("codex.noDesc"))}</div>`;
    const need = tipNeed(e);
    html += `<div class="nst-cx-tip"><div class="nst-camp-label">${escapeHtml(t("codex.tip"))}</div>`;
    if (kills >= need) {
      const tip = enemyTip(e.id);
      html += `<div class="nst-cx-text${tip ? "" : " muted"}">${escapeHtml(tip || t("codex.noTip"))}</div>`;
    } else {
      html += `<div class="nst-cx-lockline">${CAMP_ICONS.lock}<span>${escapeHtml(t("codex.tipLocked", { n: need - kills }))}</span></div>
        <i class="nst-cx-bar"><i style="width:${((kills / need) * 100).toFixed(1)}%"></i></i>`;
    }
    return html + `</div>`;
  }

  // ---- thẻ Trang bị ----
  const bestRarity = (id: string): Rarity | null => {
    const v = meta.itemSeen(id);
    return v >= 0 ? (RARITIES[Math.min(4, v)] ?? null) : null;
  };

  function itemList(): string {
    let html = `<div class="nst-cx-grid items">`;
    for (const d of EQUIP_LIST) {
      const r = bestRarity(d.id);
      html += `<button type="button" class="nst-cx-tile${r ? "" : " unknown"}${sel.item === d.id ? " on" : ""}" data-id="${d.id}">
        <span class="nst-camp-item${r ? ` nst-camp-rar-${r}` : ""}">${itemArtHtml(d.id)}${SLOT_ICONS[d.slot]}</span>
        <span class="nst-cx-tname">${escapeHtml(equipName(d))}</span><small class="${r ? `nst-camp-rar-${r} nst-camp-rar-text` : ""}">${escapeHtml(r ? rarityName(r) : t("codex.itemNever"))}</small></button>`;
    }
    return html + `</div>`;
  }

  function itemDetail(): string {
    const d = EQUIPS[sel.item];
    if (!d) return `<div class="nst-cx-hint">${escapeHtml(t("codex.pickHint"))}</div>`;
    const r = bestRarity(d.id);
    let html = `<div class="nst-cx-dhead"><span class="nst-camp-item big${r ? ` nst-camp-rar-${r}` : " unknown"}">${itemArtHtml(d.id)}${SLOT_ICONS[d.slot]}</span><div class="nst-cx-dtitle">
      <div class="nst-cx-dname${r ? ` nst-camp-rar-${r} nst-camp-rar-text` : ""}">${escapeHtml(equipName(d))}</div>
      <div class="nst-cx-dmeta"><span class="nst-cx-rank">${escapeHtml(slotName(d.slot))}</span></div></div></div>`;
    html += `<div class="nst-cx-text flavor">${escapeHtml(equipFlavor(d))}</div>`;
    const stats = [d.main, d.second].filter((m): m is NonNullable<typeof m> => !!m).map((m) => escapeHtml(statName(m.stat)));
    html += `<div class="nst-cx-stats">${stats.map((s) => `<span>${s}</span>`).join("")}</div>`;
    html += `<div class="nst-camp-label">${escapeHtml(r ? t("codex.itemBest") : t("codex.itemNever"))}</div><div class="nst-cx-rars">`;
    const best = r ? RARITIES.indexOf(r) : -1;
    RARITIES.forEach((x, i) => {
      html += `<span class="nst-camp-rar-${x}${i <= best ? " got" : ""}${i === best ? " best" : ""}"><i></i>${escapeHtml(rarityName(x))}</span>`;
    });
    return html + `</div>`;
  }

  // ---- thẻ Ký ức ----
  function memoryList(): string {
    const seen = STORY_PANELS.filter((p) => meta.seen(p.id) && storyHasContent(p.id));
    let html = `<div class="nst-cx-sec">${escapeHtml(t("codex.stories"))}</div>`;
    html +=
      seen.length === 0
        ? `<div class="nst-cx-hint left">${escapeHtml(t("codex.noStories"))}</div>`
        : `<div class="nst-cx-stories">${seen.map((p) => `<button type="button" class="nst-cx-story" data-story="${p.id}">${CAMP_ICONS.play}<span>${escapeHtml(storyTitle(p))}</span></button>`).join("")}</div>`;
    for (const ch of CHAPTERS) {
      const rows = MEMORY_LIST.filter((m) => m.chapter === ch.id);
      if (rows.length === 0) continue;
      html += `<div class="nst-cx-sec">${escapeHtml(t("stage.chapter", { n: ch.id }))}, ${escapeHtml(chapterName(ch.id))}</div><div class="nst-cx-mems">`;
      for (const m of rows) {
        const open = meta.memoryUnlocked(m.id);
        html += `<button type="button" class="nst-cx-mem${open ? "" : " locked"}${sel.memory === m.id ? " on" : ""}" data-id="${m.id}">
          <span class="nst-cx-memicon">${open ? CAMP_ICONS.memory : CAMP_ICONS.lock}</span>
          <span class="nst-cx-memtext"><b>${escapeHtml(open ? memoryTitle(m) : t("codex.memLocked"))}</b>${open ? "" : `<small>${escapeHtml(sourceText(m.id))}</small>`}</span></button>`;
      }
      html += `</div>`;
    }
    return html;
  }

  function sourceText(id: string): string {
    const m = memoryById(id);
    if (!m) return "";
    return m.source === "boss" ? t("codex.memSrcBoss", { stage: m.stage ?? "" }) : t("codex.memSrcElite", { n: m.chapter });
  }

  function memoryDetail(): string {
    const m = memoryById(sel.memory);
    if (!m) return `<div class="nst-cx-hint">${escapeHtml(t("codex.pickHint"))}</div>`;
    if (meta.memoryUnlocked(m.id)) return `<div class="nst-cx-memread">${memoryBodyHtml(m.id)}</div>`;
    return `<div class="nst-cx-memlock"><span class="nst-cx-face unknown big">${CAMP_ICONS.lock}</span>
      <div class="nst-cx-dname">${escapeHtml(t("codex.memLocked"))}</div><div class="nst-cx-text muted">${escapeHtml(sourceText(m.id))}</div></div>`;
  }

  // ---- vẽ ----
  function counts(): string {
    if (tab === "enemy") {
      const n = CODEX_ENEMIES.filter((e) => meta.enemyKills(e.id) > 0).length;
      return t("codex.found", { n, total: CODEX_ENEMIES.length });
    }
    if (tab === "item") {
      const n = EQUIP_LIST.filter((d) => meta.itemSeen(d.id) >= 0).length;
      return t("codex.items", { n, total: EQUIP_LIST.length });
    }
    const n = MEMORY_LIST.filter((m) => meta.memoryUnlocked(m.id)).length;
    return t("codex.memories", { n, total: MEMORY_LIST.length });
  }

  function defaultSel(): void {
    if (tab === "enemy" && !CODEX_ENEMY[sel.enemy]) sel.enemy = (CODEX_ENEMIES.find((e) => meta.enemyKills(e.id) > 0) ?? CODEX_ENEMIES[0])?.id ?? "";
    if (tab === "item" && !EQUIPS[sel.item]) sel.item = (EQUIP_LIST.find((d) => meta.itemSeen(d.id) >= 0) ?? EQUIP_LIST[0])?.id ?? "";
    if (tab === "memory" && !memoryById(sel.memory)) sel.memory = (MEMORY_LIST.find((m) => meta.memoryUnlocked(m.id)) ?? MEMORY_LIST[0])?.id ?? "";
  }

  function render(): void {
    defaultSel();
    setText(f.kicker, t("codex.kicker"));
    setText(f.title, t("codex.title"));
    f.close.setAttribute("aria-label", t("set.back"));
    setHtml(
      f.headExtra,
      `<span class="nst-cx-count">${escapeHtml(counts())}</span><div class="nst-camp-seg nst-cx-tabs">${TABS.map((x) => `<button type="button" class="${x === tab ? "on" : ""}" data-tab="${x}">${escapeHtml(t(`codex.tab.${x}`))}</button>`).join("")}</div>`,
    );
    f.root.dataset.tab = tab;
    setHtml(list, tab === "enemy" ? enemyList() : tab === "item" ? itemList() : memoryList());
    setHtml(detail, tab === "enemy" ? enemyDetail() : tab === "item" ? itemDetail() : memoryDetail());
  }

  // ---- thao tác ----
  f.headExtra.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-tab]");
    if (!b?.dataset.tab || b.dataset.tab === tab) return;
    tab = b.dataset.tab as Tab;
    render();
    list.scrollTop = 0;
    detail.scrollTop = 0;
  });
  list.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const st = el.closest<HTMLElement>("[data-story]");
    if (st?.dataset.story) {
      void story.play(st.dataset.story, { replay: true });
      return;
    }
    const b = el.closest<HTMLElement>("[data-id]");
    if (!b?.dataset.id) return;
    sel[tab] = b.dataset.id;
    render();
    detail.scrollTop = 0;
  });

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
      render();
      f.setOpen(true);
      list.querySelector<HTMLElement>(".on")?.scrollIntoView({ block: "nearest" });
    },
    close: () => f.setOpen(false),
    isOpen: () => f.isOpen(),
    dispose(): void {
      for (const off of offs) off();
      f.root.remove();
    },
  };
}

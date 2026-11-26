/**
 * Vỏ trại lửa: phủ lên cảnh 3D nhân vật đứng cạnh lửa (nhánh render dựng cảnh, ba nhân vật phụ quanh lửa).
 * Góc trái trên: tên, lực chiến, ba viên thuốc tài nguyên. Góc phải trên: nút Đồng hành (co-op LAN, có số người
 * khi trong phòng, dải thành viên ngay dưới) và nút Cài đặt. Khách trong phòng không chọn ải: Xuất chinh đổi
 * thành "Chờ chủ phòng".
 * Góc phải dưới (tầm ngón cái): nút to "Xuất chinh" mở màn chọn ải, bốn nút tròn xếp theo cung quanh nó:
 * Trang bị, Nguyệt Ấn, Rương, Codex (có chấm báo khi nâng cấp được). Góc trái dưới: ba nút chân dung
 * nhân vật phụ (src/ui/camp/npc.ts). Giữa để trống cho nhân vật. Mỗi lúc chỉ một màn phủ hoặc một hộp thoại mở,
 * mở thì các nút trại ẩn đi. Phím Escape đóng màn đang mở.
 * Tranh truyện (src/ui/story): prologue lần đầu vào trại, ch<N>Outro khi về trại sau lần đầu thắng ải cuối chương N,
 * ch<N>Intro do màn chọn ải chiếu trước lượt đầu của chương. Chỉ đọc meta qua MetaApi, vẽ lại khi meta.onChange
 * hoặc đổi ngôn ngữ.
 */
import "./camp.css";
import "./shell.css";
import { CHAPTERS } from "../../data/chapters";
import { CHEST_LIST } from "../../data/chests";
import { EQUIP_SLOTS } from "../../data/equipment";
import { SIGIL_NODES } from "../../data/sigils";
import type { AppMode, PresentationContext } from "../../game/context";
import { onLangChange, t } from "../i18n";
import { groupNumber } from "../runText";
import { mountHeroAvatar } from "../storyText";
import { createStoryViewer } from "../story/storyViewer";
import type { StoryViewer } from "../story/storyViewer";
import { CAMP_ICONS } from "./campIcons";
import { createCoopCampStrip } from "../coop/campStrip";
import { createCoopScreen } from "../coop/lobby";
import { COOP_ICONS } from "../coop/util";
import { createChestScreen } from "./chest";
import { createCodexScreen } from "./codex";
import { createEquipmentScreen } from "./equipment";
import { createCampNpcs } from "./npc";
import type { NpcScreen } from "./npc";
import { setText } from "./screenFrame";
import { createSettingsScreen } from "./settings";
import { createSigilScreen } from "./sigil";
import { createStageScreen } from "./stages";
import { createToast } from "./toast";
import type { CampScreen, CampScreenFactory } from "./types";

export type CampScreenName = "stages" | "equip" | "sigil" | "chest" | "codex" | "settings" | "coop";

export interface CampShell {
  /** Mở một màn phủ (dùng cho trang thử và debug). */
  open(name: CampScreenName): void;
  closeAll(): void;
  /** Mở hộp thoại một nhân vật phụ (trang thử). */
  talk(npc: "smith" | "keeper" | "merchant"): void;
  /** Trình xem tranh truyện của trại (trang thử, Codex). */
  readonly story: StoryViewer;
  /** Xét lại luật tự hiện tranh truyện ở trại (prologue, outro). */
  checkStory(): void;
  dispose(): void;
}

type Res = "gold" | "crystal" | "shard";
const RES: readonly Res[] = ["gold", "crystal", "shard"];

/** Nút tròn của trại (trừ Xuất chinh). */
const RING = ["equip", "sigil", "chest", "codex"] as const;

const NPC_SCREEN: Record<NpcScreen, CampScreenName> = { equipment: "equip", sigil: "sigil", chest: "chest" };

export function createCampShell(ctx: PresentationContext): CampShell {
  const meta = ctx.meta;
  const root = document.createElement("div");
  root.className = "nst-camp nst-camp-theme";
  const ringBtn = (name: (typeof RING)[number]): string =>
    `<button type="button" class="nst-camp-rbtn" data-open="${name}"><span class="nst-camp-rbtn-disc">${CAMP_ICONS[name === "chest" ? "chestMoon" : name]}</span><span class="nst-camp-rbtn-label"></span><i class="nst-camp-dot"></i></button>`;
  root.innerHTML = `<div class="nst-camp-shell">
      <div class="nst-camp-id">
        <div class="nst-camp-name"><span class="nst-camp-seal">${CAMP_ICONS.sigil}</span><span class="nst-camp-hero"></span></div>
        <div class="nst-camp-power"><span class="nst-camp-power-icon">${CAMP_ICONS.power}</span><span class="nst-camp-power-label"></span><b></b></div>
        <div class="nst-camp-pills">${RES.map(
          (r) => `<span class="nst-camp-pill ${r}" data-res="${r}"><span class="nst-camp-pill-icon">${CAMP_ICONS[r]}</span><b></b></span>`,
        ).join("")}</div>
      </div>
      <div class="nst-camp-top"><button type="button" class="nst-camp-rbtn nst-camp-coopbtn" data-open="coop"><span class="nst-camp-rbtn-disc">${COOP_ICONS.coop}</span><span class="nst-camp-rbtn-label"></span></button><button type="button" class="nst-camp-rbtn nst-camp-gear" data-open="settings"><span class="nst-camp-rbtn-disc">${CAMP_ICONS.settings}</span><span class="nst-camp-rbtn-label"></span></button></div>
      <div class="nst-npcs"></div>
      <div class="nst-camp-actions">
        <button type="button" class="nst-camp-rbtn nst-camp-sortie" data-open="stages"><span class="nst-camp-rbtn-disc">${CAMP_ICONS.sortie}</span><span class="nst-camp-rbtn-label"></span></button>
        ${RING.map(ringBtn).join("")}
      </div>
    </div>
    <div class="nst-camp-host"></div>`;
  ctx.uiRoot.appendChild(root);
  const q = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T;
  const host = q<HTMLElement>(".nst-camp-host");
  const toast = createToast(root);
  const story = createStoryViewer(root, meta);
  const heroEl = q<HTMLElement>(".nst-camp-hero");
  // Ảnh đại diện Dạ Liêm thay dấu ấn trong khối tên (ảnh lỗi thì giữ dấu ấn).
  mountHeroAvatar(q<HTMLElement>(".nst-camp-seal"));
  const powerLabel = q<HTMLElement>(".nst-camp-power-label");
  const powerNum = q<HTMLElement>(".nst-camp-power b");
  const pills = {} as Record<Res, { el: HTMLElement; num: HTMLElement; last: number }>;
  for (const r of RES) {
    const el = q<HTMLElement>(`.nst-camp-pill.${r}`);
    pills[r] = { el, num: el.querySelector("b") as HTMLElement, last: -1 };
  }
  const btn = (name: CampScreenName): HTMLButtonElement => q(`[data-open="${name}"]`);

  // Chạm trên vỏ không lọt xuống cần ảo hay canvas.
  root.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("button, .nst-camp-screen, .nst-talk, .nst-story")) e.stopPropagation();
  });
  q<HTMLElement>(".nst-camp-shell").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-open]");
    if (!b) return;
    e.stopPropagation();
    b.blur();
    // Khách trong phòng co-op: chủ phòng chọn ải cho cả phòng.
    if (b.dataset.open === "stages" && coopStrip.sortieLocked()) {
      toast.show(t("coop.notice.waitHost"));
      return;
    }
    open(b.dataset.open as CampScreenName);
  });
  const coopStrip = createCoopCampStrip(ctx, {
    shell: q<HTMLElement>(".nst-camp-shell"),
    coopBtn: btn("coop"),
    sortieBtn: btn("stages"),
    sortieLabel: () => t("camp.sortie"),
  });

  // ---- nhân vật phụ ----
  let talking = false;
  const npcs = createCampNpcs({
    meta,
    row: q<HTMLElement>(".nst-npcs"),
    overlay: root,
    openScreen: (s) => open(NPC_SCREEN[s]),
    onTalk: (on) => {
      talking = on;
      syncCovered();
    },
  });

  // ---- màn phủ ----
  const factories: Record<CampScreenName, CampScreenFactory> = {
    stages: (deps) => createStageScreen(deps, toast, story),
    equip: createEquipmentScreen,
    sigil: createSigilScreen,
    chest: (deps) => createChestScreen(deps, toast),
    codex: (deps) => createCodexScreen(deps, story),
    settings: (deps) => createSettingsScreen(deps, { inRun: false, toast }),
    coop: (deps) => createCoopScreen(deps, toast),
  };
  const screens = new Map<CampScreenName, CampScreen>();
  let current: CampScreenName | null = null;

  /** Dựng màn lúc mở lần đầu, để vỏ nạp nhanh và màn nhánh khác lỗi cũng không làm hỏng cả trại. */
  function screen(name: CampScreenName): CampScreen {
    let s = screens.get(name);
    if (!s) {
      s = factories[name]({ ctx, host, requestClose: () => closeAll() });
      screens.set(name, s);
    }
    return s;
  }

  function syncCovered(): void {
    root.classList.toggle("screen-open", current !== null || talking);
  }

  function open(name: CampScreenName): void {
    if (current === name && screen(name).isOpen()) return;
    closeAll();
    current = name;
    screen(name).open();
    syncCovered();
  }

  function closeAll(): void {
    npcs.closeTalk();
    for (const s of screens.values()) if (s.isOpen()) s.close();
    current = null;
    syncCovered();
  }

  const onKey = (e: KeyboardEvent): void => {
    if (e.code !== "Escape" || ctx.app.mode !== "camp" || story.isOpen() || (current === null && !talking)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closeAll();
  };
  window.addEventListener("keydown", onKey, { capture: true });

  // ---- tranh truyện tự hiện ở trại ----
  /** Prologue lần đầu vào trại, rồi tranh khép chương của mọi chương đã thắng ải cuối mà chưa xem. */
  function checkStory(): void {
    if (ctx.app.mode !== "camp") return;
    const ids: string[] = [];
    if (story.shouldShow("prologue")) ids.push("prologue");
    for (const ch of CHAPTERS) {
      const last = ch.stages[ch.stages.length - 1];
      if (last && (meta.stageRecord(last)?.clears ?? 0) > 0 && story.shouldShow(`ch${ch.id}Outro`)) ids.push(`ch${ch.id}Outro`);
    }
    if (ids.length === 0) return;
    closeAll();
    for (const id of ids) void story.play(id);
  }

  // ---- chữ, số, chấm báo ----
  function relang(): void {
    setText(heroEl, t("camp.hero"));
    setText(powerLabel, t("camp.power"));
    const labels: Record<CampScreenName, string> = {
      stages: t("camp.sortie"),
      equip: t("camp.equip"),
      sigil: t("camp.sigil"),
      chest: t("camp.chest"),
      codex: t("camp.codex"),
      settings: t("camp.settings"),
      coop: t("camp.coop"),
    };
    for (const name of Object.keys(labels) as CampScreenName[]) {
      const b = btn(name);
      setText(b.querySelector(".nst-camp-rbtn-label") as HTMLElement, labels[name]);
      b.setAttribute("aria-label", labels[name]);
    }
    for (const r of RES) {
      pills[r].el.title = t(`res.${r}`);
      pills[r].last = -1;
    }
    coopStrip.refresh();
    refresh(false);
  }

  function refresh(flash = true): void {
    const d = meta.data;
    setText(powerNum, groupNumber(meta.power()));
    for (const r of RES) {
      const p = pills[r];
      const v = d[r];
      if (v === p.last) continue;
      const changed = p.last >= 0;
      p.last = v;
      setText(p.num, groupNumber(v));
      if (flash && changed) {
        p.el.classList.remove("flash");
        void p.el.offsetWidth;
        p.el.classList.add("flash");
      }
    }
    setDot("sigil", sigilUpgradable());
    setDot("equip", equipUpgradable());
    setDot("chest", chestAffordable());
    npcs.refresh();
  }

  function setDot(name: CampScreenName, on: boolean): void {
    const dot = btn(name).querySelector(".nst-camp-dot");
    if (dot && dot.classList.contains("on") !== on) dot.classList.toggle("on", on);
  }

  /** Có nút Nguyệt Ấn đã mở mà đủ mảnh ấn để lên cấp. */
  function sigilUpgradable(): boolean {
    const shard = meta.data.shard;
    for (const n of SIGIL_NODES) {
      if (!meta.sigilUnlocked(n.id)) continue;
      const cost = meta.sigilCost(n.id);
      if (cost > 0 && cost <= shard) return true;
    }
    return false;
  }

  /** Có món đang mặc mà đủ vàng nâng thêm một cấp. */
  function equipUpgradable(): boolean {
    const gold = meta.data.gold;
    for (const slot of EQUIP_SLOTS) {
      const uid = meta.data.equipped[slot];
      if (uid === null || uid === undefined) continue;
      const cost = meta.upgradeCost(uid);
      if (cost > 0 && cost <= gold) return true;
    }
    return false;
  }

  /** Đủ tinh thể mở mười rương (rương đầu tiên). */
  function chestAffordable(): boolean {
    try {
      const id = CHEST_LIST[0]?.id;
      if (!id) return false;
      const cost = meta.chestCost(id, 10);
      return cost > 0 && cost <= meta.data.crystal;
    } catch {
      return false;
    }
  }

  const onMode = (mode: AppMode): void => {
    if (mode !== "camp") closeAll();
    else {
      refresh(false);
      checkStory();
    }
  };

  relang();
  const offs = [meta.onChange(() => refresh()), onLangChange(relang), ctx.app.onMode(onMode)];
  checkStory();

  return {
    open,
    closeAll,
    talk: (id) => npcs.openTalk(id),
    story,
    checkStory,
    dispose(): void {
      for (const off of offs) off();
      window.removeEventListener("keydown", onKey, { capture: true });
      for (const s of screens.values()) s.dispose();
      screens.clear();
      npcs.dispose();
      coopStrip.dispose();
      story.dispose();
      toast.dispose();
      root.remove();
    },
  };
}

import "./result.css";
import "./resultFx.css";
import { playUi } from "../audio/index";
import { preloadArt, itemArtHtml } from "./camp/art";
import { STAGES } from "../data/stages";
import type { ItemInstance, Rarity } from "../data/equipment";
import type { RunLoot } from "../meta/types";
import type { RunPlayerState, RunStats } from "../sim/run/runState";
import { CAMP_ICONS, SLOT_ICONS } from "./camp/campIcons";
import { t } from "./i18n";
import { CRESCENT_SVG } from "./icons";
import {
  AURA_HOST,
  EASE_OUT,
  JUICE_COLORS,
  Sequence,
  auraHtml,
  burstAt,
  countUp,
  flashScreen,
  fxReveal,
  fxStamp,
  hasAura,
  inkSplatSvg,
  popIn,
  reducedMotion,
  ringAt,
  riseIn,
  shake,
  slam,
} from "./juice";
import { fellHtml } from "./lastHit";
import type { FellBy } from "./lastHit";
import { createMemoryReader } from "./story/memoryReader";
import type { MemoryReader } from "./story/memoryReader";
import { memoryById, memoryTitle } from "./storyText";
import {
  compactNumber,
  escapeHtml,
  formatTicks,
  groupNumber,
  itemName,
  itemSlot,
  rarityName,
  rewardIconHtml,
  slotName,
  stageName,
  starText,
} from "./runText";

export interface ResultData {
  victory: boolean;
  stars: readonly boolean[];
  stats: RunStats;
  stageId: string;
  /** Phòng đang đứng lúc kết thúc (0 trở đi) và tổng số phòng. */
  roomIndex: number;
  roomTotal: number;
  player: RunPlayerState | null;
  /** Đòn cuối hạ người chơi (chỉ dùng khi thua), null nếu không rõ. */
  fell?: FellBy | null;
}

export interface ResultActions {
  restart(): void;
  toCamp(): void;
  /** Thứ vừa nhận (ctx.app.lastLoot), null nếu chưa có hoặc sân thử. */
  loot(): RunLoot | null;
  /** Máy này chơi lại được không (khách co-op thì không, chỉ chủ phòng). Không có thì coi như được. */
  canRestart?(): boolean;
}

/**
 * Màn kết quả cuối lượt chơi. Thắng: "Qua Ải", ba trăng khuyết kèm điều kiện (sao mới đạt có nhãn "Mới"),
 * thống kê, hàng ân thưởng đã nhặt, phần "Nhận được" (vàng, mảnh ấn, tinh thể, đồ rơi, đồ tự phân giải),
 * hai nút: Về trại (chính) và Chơi lại. Thua: "Gục Ngã", phòng đã tới, gục dưới tay ai kèm mẹo trong codex,
 * cùng phần còn lại.
 * Phím Enter về trại, phím R chơi lại. Chạm không lọt xuống game. Chạm món đồ để xem tên.
 * Khách co-op không chơi lại được (chủ phòng quyết định): ẩn nút Chơi lại, bỏ phím R, hiện một dòng giải thích.
 * Mảnh ký ức vừa mở (loot.memories) hiện thành hàng nút dưới phần "Nhận được", chạm để đọc ngay.
 */
export class ResultScreen {
  private readonly root: HTMLDivElement;
  private readonly box: HTMLElement;
  private shown = false;
  private fired = false;
  private data: ResultData | null = null;
  private loot: RunLoot | null = null;
  /** Món đang xem tên (chỉ số trong danh sách đồ rơi rồi tới đồ phân giải). */
  private picked = 0;

  private readonly actions: ResultActions;
  private readonly reader: MemoryReader;
  /** Màn diễn lúc hiện (đóng dấu tiêu đề, trăng, số chạy). Hủy khi đóng hoặc vẽ lại. */
  private readonly seq = new Sequence();
  private stops: (() => void)[] = [];
  /** Đích và cách in của từng ô thống kê (data-c trỏ vào đây), để đếm số chạy. */
  private counts: { to: number; fmt: (v: number) => string }[] = [];

  constructor(parent: HTMLElement, actions: ResultActions) {
    this.actions = actions;
    this.root = document.createElement("div");
    this.root.className = "nst-result";
    this.box = document.createElement("div");
    this.box.className = "nst-result-box";
    this.root.appendChild(this.box);
    this.root.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.root.addEventListener("click", (e) => {
      e.stopPropagation();
      const el = e.target as HTMLElement;
      const mem = el.closest<HTMLElement>("[data-mem]");
      if (mem?.dataset.mem) {
        this.reader.show(mem.dataset.mem);
        return;
      }
      const item = el.closest<HTMLElement>("[data-item]");
      if (item) {
        this.pick(Number(item.dataset.item));
        return;
      }
      const btn = el.closest<HTMLElement>("[data-act]");
      if (btn?.dataset.act === "camp") this.fire("camp");
      else if (btn?.dataset.act === "again") this.fire("again");
    });
    window.addEventListener("keydown", this.onKey, { capture: true });
    parent.appendChild(this.root);
    this.reader = createMemoryReader(parent);
    preloadArt();
  }

  get visible(): boolean {
    return this.shown;
  }

  show(d: ResultData): void {
    this.stopIntro();
    this.data = d;
    this.loot = this.actions.loot();
    this.picked = 0;
    this.render();
    this.root.classList.toggle("victory", d.victory);
    this.root.classList.toggle("defeat", !d.victory);
    this.fired = false;
    const first = !this.shown;
    if (!this.shown) {
      this.shown = true;
      this.root.classList.add("on");
    }
    (this.box.querySelector(".nst-btn") as HTMLElement | null)?.focus({ preventScroll: true });
    if (first) this.intro(d.victory);
  }

  /** Đổi ngôn ngữ: vẽ lại nếu đang hiện (không chạy lại hoạt ảnh trăng). */
  relang(): void {
    if (!this.shown || !this.data) return;
    this.stopIntro();
    this.render();
    this.box.querySelectorAll(".nst-star.on svg").forEach((s) => ((s as SVGElement).style.animation = "none"));
  }

  hide(): void {
    if (!this.shown) return;
    this.stopIntro();
    this.shown = false;
    this.reader.hide();
    this.root.classList.remove("on");
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  }

  dispose(): void {
    this.stopIntro();
    window.removeEventListener("keydown", this.onKey, { capture: true });
    this.reader.dispose();
    this.root.remove();
  }

  private render(): void {
    const d = this.data;
    if (!d) return;
    const stage = STAGES[d.stageId];
    const s = d.stats;
    const loot = this.loot;
    let html = `<div class="nst-result-stage">${escapeHtml(stageName(d.stageId))}</div>`;
    html += `<div class="nst-result-head">${d.victory ? `<i class="nst-result-rays" aria-hidden="true"></i>` : ""}
      <div class="nst-result-ink">${inkSplatSvg(d.victory ? 21 : 5, { spikes: 8, drops: 12, stretch: 1.9 })}</div>
      <div class="nst-result-title">${t(d.victory ? "result.victory" : "result.defeat")}</div></div>`;
    if (d.victory) {
      const conds = stage?.stars ?? [];
      html += `<div class="nst-stars">`;
      for (let i = 0; i < Math.max(3, conds.length); i++) {
        const c = conds[i];
        const on = d.stars[i] === true;
        const fresh = on && loot?.newStars.includes(i) === true;
        html += `<div class="nst-star${on ? " on" : ""}${fresh ? " new" : ""}" style="--i:${i}">${CRESCENT_SVG}`;
        if (fresh) html += `<em class="nst-star-new">${t("result.newStar")}</em>`;
        html += `<span>${c ? escapeHtml(starText(c)) : ""}</span></div>`;
      }
      html += `</div>`;
    } else {
      html += `<div class="nst-result-sub">${t("result.reached", { n: Math.min(d.roomIndex + 1, d.roomTotal), total: d.roomTotal })}</div>`;
      // Thua phải trả lời được: gục vì ai, lần sau làm gì. Đặt trước bảng số vì đây là thứ người chơi dùng được.
      html += fellHtml(d.fell ?? null);
    }
    this.counts = [];
    const stat = (key: string, to: number, fmt: (v: number) => string): string => {
      this.counts.push({ to, fmt });
      return `<div class="nst-stat"><b data-c="${this.counts.length - 1}">${fmt(to)}</b><span>${t(key)}</span></div>`;
    };
    const int = (v: number): string => String(Math.round(v));
    html += `<div class="nst-stats">
      ${stat("result.time", s.ticks, (v) => formatTicks(Math.round(v)))}
      ${stat("result.kills", s.kills, int)}
      ${stat("result.combo", s.maxCombo, int)}
      ${stat("result.damage", s.damageDealt, (v) => compactNumber(Math.round(v)))}
      ${stat("result.taken", s.damageTaken, (v) => compactNumber(Math.round(v)))}
    </div>`;
    const order = d.player?.order ?? [];
    if (order.length > 0) {
      html += `<div class="nst-result-rewards">`;
      for (const id of order.slice(0, 14)) html += rewardIconHtml(id, "xs");
      html += `</div>`;
    }
    if (loot) html += this.lootHtml(loot);
    const again = this.canRestart();
    html += `<div class="nst-result-actions">
      <button class="nst-btn" type="button" data-act="camp">${t("result.camp")}</button>
      ${again ? `<button class="nst-btn ghost" type="button" data-act="again">${t(d.victory ? "result.again" : "result.retry")}</button>` : ""}
      ${again ? "" : `<span class="nst-result-hostnote">${t("coop.hostRestart")}</span>`}
      <span class="nst-modal-key">${t(again ? "result.keys" : "result.keysCamp")}</span></div>`;
    this.box.innerHTML = html;
  }

  /** Phần "Nhận được": hàng viên thuốc tài nguyên, hàng ô đồ tròn, dòng tên món đang chọn. */
  private lootHtml(loot: RunLoot): string {
    const items = this.lootItems(loot);
    const pill = (cls: "gold" | "shard" | "crystal", n: number): string =>
      n > 0 ? `<span class="nst-camp-pill ${cls}"><span class="nst-camp-pill-icon">${CAMP_ICONS[cls]}</span>+${groupNumber(n)}</span>` : "";
    let row = pill("gold", loot.gold) + pill("shard", loot.shard) + pill("crystal", loot.crystal);
    items.forEach((it, i) => {
      const slot = itemSlot(it.item);
      const r = it.item.rarity;
      const glow = !it.salvaged && hasAura(r);
      row += `<button type="button" class="nst-camp-item nst-camp-rar-${r}${glow ? ` ${AURA_HOST}` : ""}${it.salvaged ? " salvaged" : ""}${i === this.picked ? " picked" : ""}"
        data-item="${i}" data-rar="${r}" aria-label="${escapeHtml(itemName(it.item))}">${glow ? auraHtml(r, it.item.uid) : ""}${itemArtHtml(it.item.defId)}${slot ? SLOT_ICONS[slot] : ""}</button>`;
    });
    if (loot.firstClear) row += `<span class="nst-loot-first">${t("result.firstClear")}</span>`;
    if (!row) row = `<span class="nst-loot-none">${t("result.nothing")}</span>`;
    let caption = "";
    const cur = items[this.picked];
    if (cur) {
      const slot = itemSlot(cur.item);
      caption = `<span class="nst-camp-rar-${cur.item.rarity} nst-camp-rar-text">${escapeHtml(
        t("result.itemLine", { name: itemName(cur.item), rarity: rarityName(cur.item.rarity), slot: slot ? slotName(slot) : "" }),
      )}</span>`;
      if (cur.salvaged) caption += ` <span class="nst-loot-salv">${t("result.salvaged")}, ${t("result.salvagedGold", { n: groupNumber(cur.gold) })}</span>`;
    }
    let mems = "";
    for (const id of loot.memories ?? []) {
      const m = memoryById(id);
      if (!m) continue;
      mems += `<button type="button" class="nst-loot-mem" data-mem="${escapeHtml(id)}"><span class="nst-loot-memicon">${CAMP_ICONS.memory}</span>
        <span class="nst-loot-memtext"><small>${t("result.memory")}</small><b>${escapeHtml(memoryTitle(m))}</b></span></button>`;
    }
    return `<div class="nst-loot nst-camp-theme"><div class="nst-loot-label">${t("result.loot")}</div>
      <div class="nst-loot-row">${row}</div><div class="nst-loot-cap">${caption}</div>${mems ? `<div class="nst-loot-mems">${mems}</div>` : ""}</div>`;
  }

  private lootItems(loot: RunLoot): { item: ItemInstance; salvaged: boolean; gold: number }[] {
    return [
      ...loot.items.map((item) => ({ item, salvaged: false, gold: 0 })),
      ...loot.salvaged.map((s) => ({ item: s.item, salvaged: true, gold: s.gold })),
    ];
  }

  private pick(i: number): void {
    if (i === this.picked) return;
    this.stopIntro();
    this.picked = i;
    this.render();
    this.box.querySelectorAll(".nst-star.on svg").forEach((s) => ((s as SVGElement).style.animation = "none"));
  }

  /** Dừng màn diễn: tua hoạt ảnh tới cuối, số chạy nhảy về số thật. */
  private stopIntro(): void {
    this.seq.cancel(true);
    for (const s of this.stops) s();
    this.stops = [];
  }

  /**
   * Màn diễn lúc hiện: tiêu đề đóng dấu đè lên vết mực (thắng thì có
   * tia sáng xoay phía sau), rung khung, mực văng; từng trăng khuyết đập xuống kèm tia lửa và tiếng chuông;
   * số liệu chạy đếm; phần thưởng và đồ rơi bật vào lần lượt, đồ Sử thi, Huyền thoại bùng sáng.
   * Nút bấm hiện sớm để không bắt người chơi chờ.
   */
  private intro(victory: boolean): void {
    if (reducedMotion()) return;
    const box = this.box;
    const seq = this.seq;
    const keep = (a: Animation | null): void => void seq.keep(a);
    const q = <T extends Element>(sel: string): T | null => box.querySelector<T>(sel);
    const all = <T extends Element>(sel: string): T[] => Array.from(box.querySelectorAll<T>(sel));
    const { crimson, gold, paper } = JUICE_COLORS;

    const stage = q<HTMLElement>(".nst-result-stage");
    const title = q<HTMLElement>(".nst-result-title");
    const ink = q<HTMLElement>(".nst-result-ink");
    const rays = q<HTMLElement>(".nst-result-rays");
    if (stage) keep(riseIn(stage, 80, 320));
    if (ink) {
      keep(
        ink.animate(
          [
            { scale: "0.2", rotate: "-18deg", opacity: 0 },
            { scale: "1.1", rotate: "2deg", opacity: 1, offset: 0.6 },
            { scale: "1", rotate: "0deg", opacity: 1 },
          ],
          { duration: 420, delay: victory ? 200 : 380, easing: "ease-out", fill: "backwards" },
        ),
      );
    }
    let t = 0;
    if (victory && title) {
      if (rays) keep(rays.animate([{ opacity: 0, scale: "0.3" }, { opacity: 1, scale: "1" }], { duration: 760, delay: 420, easing: EASE_OUT, fill: "backwards" }));
      const ms = 460;
      keep(slam(title, { from: 2.6, rot: -3, ms, delay: 200 }));
      seq.at(200 + ms * 0.55, () => {
        fxStamp(title, crimson);
        keep(shake(box, { amp: 7, ms: 380 }));
        flashScreen("#ffd9a0", 0.14, 360);
        playUi("stamp");
      });
      t = 760;
      // Trăng khuyết: trăng đạt đập xuống lần lượt, trăng chưa đạt hiện lặng lẽ.
      let n = 0;
      for (const st of all<HTMLElement>(".nst-star")) {
        const svg = st.querySelector("svg");
        if (!svg) continue;
        if (!st.classList.contains("on")) {
          keep(riseIn(st, 640, 300, 6));
          continue;
        }
        const at = t + n * 280;
        const idx = n;
        keep(
          svg.animate(
            [
              { scale: "2.4", rotate: "-30deg", opacity: 0 },
              { scale: "0.9", rotate: "0deg", opacity: 1, offset: 0.65 },
              { scale: "1", rotate: "0deg", opacity: 1 },
            ],
            { duration: 400, delay: at, easing: "cubic-bezier(0.5, 0, 0.8, 0.5)", fill: "backwards" },
          ),
        );
        seq.at(at + 260, () => {
          ringAt(svg, { color: crimson, from: 10, to: 54, ms: 420, width: 2.5 });
          burstAt(svg, { colors: [crimson, gold, paper], count: 16, speed: [120, 340], life: [0.35, 0.7], size: [1.8, 3.8], kinds: ["spark", "star"], radius: 12 });
          playUi("star", 0.85, idx);
        });
        const label = st.querySelector("span");
        if (label) keep(riseIn(label, at + 200, 260, 6));
        const fresh = st.querySelector(".nst-star-new");
        if (fresh) keep(popIn(fresh, at + 420, 360, 0.2));
        n++;
      }
      t += n * 280 + 120;
    } else if (title) {
      // Thua: chữ rơi nặng, khung khựng lại, mực nhỏ giọt xuống.
      const ms = 640;
      keep(
        title.animate(
          [
            { translate: "0 -48px", opacity: 0, filter: "blur(5px)" },
            { translate: "0 5px", opacity: 1, filter: "blur(0px)", offset: 0.75 },
            { translate: "0 0", opacity: 1, filter: "blur(0px)" },
          ],
          { duration: ms, delay: 220, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "backwards" },
        ),
      );
      seq.at(220 + ms * 0.75, () => {
        keep(shake(box, { amp: 5, ms: 320 }));
        burstAt(title, { colors: ["#3a0710", "#5c0914"], kinds: ["ink"], count: 14, speed: [60, 200], life: [0.6, 1.1], size: [2, 4.5], angle: 90, spread: 140, gravity: 520, drag: 1.5, radius: 18 });
      });
      for (const el of all<HTMLElement>(".nst-result-sub, .nst-fell")) keep(riseIn(el, 760, 340));
      t = 900;
    }

    // Số liệu chạy đếm.
    all<HTMLElement>(".nst-stat b[data-c]").forEach((b, i) => {
      const c = this.counts[Number(b.dataset.c)];
      if (!c) return;
      const at = t + i * 90;
      if (b.parentElement) keep(riseIn(b.parentElement, at, 280, 8));
      this.stops.push(countUp(b, c.to, { fmt: c.fmt, ms: 760, delay: at }));
    });
    t += 5 * 90 + 200;

    // Ân thưởng đã nhặt và phần "Nhận được".
    all<HTMLElement>(".nst-result-rewards > *").forEach((el, i) => keep(popIn(el, t + i * 35, 300, 0.4)));
    t += 160;
    const label = q<HTMLElement>(".nst-loot-label");
    if (label) keep(riseIn(label, t, 280));
    all<HTMLElement>(".nst-loot-row > *").forEach((el, i) => {
      const at = t + 120 + i * 80;
      keep(popIn(el, at, 360, 0.2));
      const r = el.dataset.rar as Rarity | undefined;
      if ((r === "epic" || r === "legend") && !el.classList.contains("salvaged")) {
        seq.at(at + 220, () => {
          fxReveal(el, r);
          playUi(r === "legend" ? "revealLegend" : "revealEpic", 0.8);
        });
      }
    });
    all<HTMLElement>(".nst-loot-mem").forEach((el, i) => keep(riseIn(el, t + 400 + i * 90, 320)));
    const acts = q<HTMLElement>(".nst-result-actions");
    if (acts) keep(riseIn(acts, 520, 320, 12));
  }

  private canRestart(): boolean {
    return this.actions.canRestart?.() ?? true;
  }

  private fire(kind: "camp" | "again"): void {
    // Chống bấm hai lần trong lúc game dựng lại lượt chơi hoặc đổi màn.
    if (!this.shown || this.fired) return;
    if (kind === "again" && !this.canRestart()) return;
    this.fired = true;
    if (kind === "camp") this.actions.toCamp();
    else this.actions.restart();
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (!this.shown || this.reader.isOpen()) return;
    const camp = e.code === "Enter" || e.code === "NumpadEnter";
    if (camp || (e.code === "KeyR" && this.canRestart())) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) this.fire(camp ? "camp" : "again");
    }
  };
}

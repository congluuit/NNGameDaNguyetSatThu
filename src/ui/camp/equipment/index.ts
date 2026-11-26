/**
 * Màn Trang bị của trại lửa. Trái: sáu ô đồ đang mặc kẹp hai bên lực chiến và bảng chỉ số tổng.
 * Phải: túi đồ dạng lưới ô tròn, lọc theo ô, sắp theo độ hiếm rồi cấp, cuộn dọc trong khung.
 * Chạm một món mở thẻ chi tiết trượt đè lên phần bên trái (túi vẫn thấy để chạm món khác so sánh).
 * Chỉ gọi MetaApi, vẽ lại khi meta.onChange phát hoặc đổi ngôn ngữ, chỉ ghi DOM khi chuỗi HTML đổi.
 */
import "./equipment.css";
import { EQUIPS, EQUIP_SLOTS, EQUIP_TUNING, RARITIES, RARITY, type EquipSlot, type ItemInstance } from "../../../data/equipment";
import { sheetPower } from "../../../data/metaStats";
import type { MetaApi } from "../../../meta/types";
import { onLangChange, t } from "../../i18n";
import { itemArtHtml, preloadArt } from "../art";
import { SLOT_ICONS } from "../campIcons";
import { AURA_HOST, auraHtml, hasAura } from "../../juice";
import type { CampScreen, CampScreenDeps, CampScreenFactory } from "../types";
import { ItemDetail, floatDelta, itemName } from "./detail";
import { createFrame, esc, fmtNum, nonZeroStats, pillHtml, setHtml, setText, slotName, statName, statValue, type Frame } from "./kit";

const LEFT_COL: EquipSlot[] = ["weapon", "helm", "armor"];
const RIGHT_COL: EquipSlot[] = ["gloves", "boots", "charm"];

type Filter = EquipSlot | "all";

/** Mũi tên xanh ở góc ô: món trong túi mạnh hơn món đang mặc cùng ô (ở ô bên trái: túi có món như vậy). */
const BETTER = `<em class="nst-eq-better" aria-hidden="true"><svg viewBox="0 0 48 48"><path fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" d="M12 30 L24 17 L36 30"/></svg></em>`;

/**
 * Ô tròn của một món: viền màu độ hiếm, ảnh món (dự phòng là biểu tượng ô), cấp ở đáy.
 * Từ Hiếm trở lên có hào quang (bộ juice), đạt cấp tối đa thì huy hiệu cấp chuyển vàng và lóe sáng.
 */
function orbHtml(item: ItemInstance | undefined, slot: EquipSlot, better = false): string {
  const up = better ? BETTER : "";
  if (!item) return `<span class="nst-eq-orb empty">${SLOT_ICONS[slot]}${up}</span>`;
  const rar = RARITY[item.rarity];
  const host = hasAura(item.rarity) ? ` ${AURA_HOST}` : "";
  const max = item.level >= rar.maxLevel ? " max" : "";
  return `<span class="nst-eq-orb r-${item.rarity}${host}" style="--rc:${rar.color}">${auraHtml(item.rarity, item.uid)}${itemArtHtml(item.defId)}${SLOT_ICONS[slot]}<b class="nst-eq-lv${max}">${item.level}</b>${up}</span>`;
}

class EquipmentScreen implements CampScreen {
  private readonly meta: MetaApi;
  private readonly f: Frame;
  private readonly slotsL: HTMLElement;
  private readonly slotsR: HTMLElement;
  private readonly powerLabel: HTMLElement;
  private readonly powerValue: HTMLElement;
  private readonly powerDelta: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly chips: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly detail: ItemDetail;
  private readonly unsubs: (() => void)[] = [];
  private filter: Filter = "all";
  /** Lực chiến lần vẽ trước (-1: vừa mở màn), đổi thì hiện số chênh bay lên. */
  private lastPower = -1;

  constructor(deps: CampScreenDeps) {
    this.meta = deps.ctx.meta;
    this.f = createFrame(deps.host, "nst-eq-equip", () => deps.requestClose());
    this.f.body.innerHTML = `<section class="nst-eq-left nst-eq-panel">
        <div class="nst-eq-col l"></div>
        <div class="nst-eq-mid"><div class="nst-eq-hero" aria-hidden="true"></div>
          <div class="nst-eq-power"><small></small><b></b><i class="nst-eq-pdelta" aria-hidden="true"></i></div>
          <div class="nst-eq-stats nst-eq-scroll"></div></div>
        <div class="nst-eq-col r"></div>
      </section>
      <section class="nst-eq-bag nst-eq-panel">
        <div class="nst-eq-chips"></div>
        <div class="nst-eq-grid nst-eq-scroll"></div>
      </section>`;
    const q = <T extends HTMLElement>(sel: string): T => this.f.body.querySelector(sel) as T;
    this.slotsL = q(".nst-eq-col.l");
    this.slotsR = q(".nst-eq-col.r");
    this.powerLabel = q(".nst-eq-power small");
    this.powerValue = q(".nst-eq-power b");
    this.powerDelta = q(".nst-eq-power .nst-eq-pdelta");
    this.stats = q(".nst-eq-stats");
    this.chips = q(".nst-eq-chips");
    this.grid = q(".nst-eq-grid");
    this.detail = new ItemDetail(this.f.body, this.meta, this.f.toast, () => this.select(null));
    preloadArt();

    const onSlot = (e: Event): void => {
      const b = (e.target as HTMLElement).closest<HTMLElement>(".nst-eq-slot");
      if (b?.dataset.slot) this.pickSlot(b.dataset.slot as EquipSlot);
    };
    this.slotsL.addEventListener("click", onSlot);
    this.slotsR.addEventListener("click", onSlot);
    this.chips.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>(".nst-eq-chip");
      if (b?.dataset.f) {
        this.filter = b.dataset.f as Filter;
        this.render();
      }
    });
    this.grid.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>(".nst-eq-item");
      if (!b?.dataset.uid) return;
      const uid = Number(b.dataset.uid);
      this.select(this.detail.current === uid ? null : uid);
    });

    this.unsubs.push(this.meta.onChange(() => this.changed()));
    this.unsubs.push(onLangChange(() => this.changed()));
  }

  open(): void {
    this.f.setOpen(true);
    this.render();
  }

  close(): void {
    this.f.setOpen(false);
    this.filter = "all";
    this.lastPower = -1;
    this.detail.show(null);
    this.grid.scrollTop = 0;
  }

  isOpen(): boolean {
    return this.f.isOpen();
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.detail.dispose();
    this.f.root.remove();
  }

  private changed(): void {
    // Màn đóng thì thôi: open() luôn vẽ theo dữ liệu mới nhất.
    if (this.f.isOpen()) this.render();
  }

  /** Chạm ô bên trái: lọc túi theo ô đó và xem món đang mặc (chạm lại thì đóng thẻ). */
  private pickSlot(slot: EquipSlot): void {
    const uid = this.meta.data.equipped[slot];
    this.filter = slot;
    if (uid === null) {
      this.detail.show(null);
      this.f.toast.show(t("eq.slotEmptyHint", { slot: slotName(slot) }), "good");
    } else {
      this.detail.show(this.detail.current === uid ? null : uid);
    }
    this.render();
  }

  private select(uid: number | null): void {
    this.detail.show(uid);
    this.render();
  }

  private render(): void {
    const d = this.meta.data;
    // Món đang xem đã mất (phân giải) thì đóng thẻ.
    if (this.detail.current !== null && !this.meta.getItem(this.detail.current)) this.detail.show(null);
    const sel = this.detail.current;

    // Tiêu đề và tài nguyên.
    if (this.f.title.textContent !== t("eq.title")) this.f.title.textContent = t("eq.title");
    this.f.close.setAttribute("aria-label", t("campkit.close"));
    const bag = d.items.filter((it) => !this.meta.isEquipped(it.uid));
    const full = bag.length >= EQUIP_TUNING.bagSize;
    setHtml(
      this.f.pills,
      pillHtml("gold", fmtNum(d.gold, 0), t("campkit.gold")) +
        pillHtml("bag", `${bag.length}/${EQUIP_TUNING.bagSize}`, t("eq.bag")).replace("nst-eq-pill bag", `nst-eq-pill bag${full ? " full" : ""}`),
    );

    // Mỗi ô chỉ đánh dấu một món: món mạnh nhất trong túi, nếu nó mạnh hơn món đang mặc (ô trống thì món nào
    // có chỉ số cũng hơn). Đánh dấu hết mọi món hơn thì gần như cả túi sáng mũi tên, mất ý nghĩa.
    const best = new Map<EquipSlot, { uid: number; power: number }>();
    for (const s of EQUIP_SLOTS) {
      const uid = d.equipped[s];
      const it = uid === null ? undefined : this.meta.getItem(uid);
      best.set(s, { uid: -1, power: it ? sheetPower(this.meta.itemSheet(it)) : 0 });
    }
    for (const it of bag) {
      const s = EQUIPS[it.defId]?.slot;
      const cur = s ? best.get(s) : undefined;
      if (!cur) continue;
      const p = sheetPower(this.meta.itemSheet(it));
      if (p > cur.power) {
        cur.uid = it.uid;
        cur.power = p;
      }
    }
    const better = new Set<number>();
    const slotBetter = new Set<EquipSlot>();
    for (const [s, b] of best) {
      if (b.uid < 0) continue;
      better.add(b.uid);
      slotBetter.add(s);
    }

    // Sáu ô đang mặc.
    const slotHtml = (s: EquipSlot): string => {
      const uid = d.equipped[s];
      const item = uid === null ? undefined : this.meta.getItem(uid);
      const cls = `nst-eq-slot${item ? "" : " empty"}${this.filter === s ? " on" : ""}${item && item.uid === sel ? " sel" : ""}`;
      const label = (item ? itemName(item) : t("eq.emptySlot")) + (slotBetter.has(s) ? `, ${t("eq.betterInBag")}` : "");
      return `<button type="button" class="${cls}" data-slot="${s}" aria-label="${esc(slotName(s))}: ${esc(label)}">${orbHtml(item, s, slotBetter.has(s))}<span class="nst-eq-slotname">${esc(slotName(s))}</span></button>`;
    };
    setHtml(this.slotsL, LEFT_COL.map(slotHtml).join(""));
    setHtml(this.slotsR, RIGHT_COL.map(slotHtml).join(""));

    // Lực chiến (đổi thì số chênh bay lên) và chỉ số tổng.
    const power = this.meta.power();
    setText(this.powerLabel, t("eq.power"));
    setText(this.powerValue, fmtNum(power, 0));
    if (this.lastPower >= 0 && power !== this.lastPower) this.flashPower(power - this.lastPower);
    this.lastPower = power;
    const rows = nonZeroStats(this.meta.sheet());
    setHtml(
      this.stats,
      rows.length === 0
        ? `<div class="nst-eq-none">${esc(t("eq.noStats"))}</div>`
        : rows.map(([k, v]) => `<div class="nst-eq-stat"><span>${esc(statName(k))}</span><b>${statValue(k, v)}</b></div>`).join(""),
    );

    // Bộ lọc túi.
    const counts: Record<string, number> = { all: bag.length };
    for (const it of bag) {
      const s = EQUIPS[it.defId]?.slot;
      if (s) counts[s] = (counts[s] ?? 0) + 1;
    }
    let chips = `<button type="button" class="nst-eq-chip all${this.filter === "all" ? " on" : ""}" data-f="all"><span>${esc(t("eq.all"))}</span></button>`;
    for (const s of EQUIP_SLOTS) {
      chips += `<button type="button" class="nst-eq-chip${this.filter === s ? " on" : ""}${counts[s] ? "" : " zero"}" data-f="${s}" aria-label="${esc(slotName(s))}"><span>${SLOT_ICONS[s]}</span></button>`;
    }
    setHtml(this.chips, chips);

    // Lưới túi: lọc, sắp theo độ hiếm giảm dần, rồi cấp, rồi ô, rồi uid.
    const rIdx = (r: ItemInstance["rarity"]): number => RARITIES.indexOf(r);
    const sIdx = (it: ItemInstance): number => EQUIP_SLOTS.indexOf(EQUIPS[it.defId]?.slot ?? "charm");
    const list = bag
      .filter((it) => this.filter === "all" || EQUIPS[it.defId]?.slot === this.filter)
      .sort((a, b) => rIdx(b.rarity) - rIdx(a.rarity) || b.level - a.level || sIdx(a) - sIdx(b) || a.uid - b.uid);
    const gridHtml =
      list.length === 0
        ? `<div class="nst-eq-none">${esc(t(bag.length === 0 ? "eq.emptyBag" : "eq.emptyFilter"))}</div>`
        : list
            .map((it) => {
              const slot = EQUIPS[it.defId]?.slot ?? "charm";
              const up = better.has(it.uid);
              const label = itemName(it) + (up ? `, ${t("eq.better")}` : "");
              return `<button type="button" class="nst-eq-item${it.uid === sel ? " sel" : ""}" data-uid="${it.uid}" aria-label="${esc(label)}">${orbHtml(it, slot, up)}</button>`;
            })
            .join("");
    setHtml(this.grid, gridHtml);

    this.f.root.classList.toggle("has-detail", sel !== null);
    this.detail.render();
  }

  /** Số chênh lực chiến bay lên cạnh con số, hoặc trên hàng nút của thẻ chi tiết khi thẻ đang che cột trái. */
  private flashPower(diff: number): void {
    if (this.detail.current !== null) this.detail.flashPower(diff);
    else floatDelta(this.powerDelta, (diff > 0 ? "+" : "-") + fmtNum(Math.abs(diff), 0), diff > 0);
  }
}

export const createEquipmentScreen: CampScreenFactory = (deps) => new EquipmentScreen(deps);

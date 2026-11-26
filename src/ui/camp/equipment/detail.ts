/**
 * Thẻ chi tiết một món đồ: tên, độ hiếm, ô, cấp, chỉ số chính và phụ, dòng tả, so sánh với món đang mặc
 * cùng ô (khi là món trong túi), và ba nút Mặc/Tháo, Nâng cấp (giữ để nâng liên tục), Phân giải (chạm hai lần).
 * Các nút giữ nguyên phần tử khi vẽ lại để giữ nút Nâng cấp không bị ngắt giữa chừng.
 */
import { EQUIPS, RARITY, type EquipSlot, type ItemInstance } from "../../../data/equipment";
import { STAT_KEYS, sheetPower, type StatKey, type StatSheet } from "../../../data/metaStats";
import type { MetaApi } from "../../../meta/types";
import { t, tData } from "../../i18n";
import { itemArtHtml } from "../art";
import { SLOT_ICONS } from "../campIcons";
import { glowHtml } from "./glow";
import { playUi } from "../../../audio/index";
import { AURA_HOST, auraHtml, fxUpgrade, hasAura, type UpgradeTier } from "../../juice";
import {
  ICON,
  costHtml,
  esc,
  failText,
  fmtNum,
  holdRepeat,
  rarityName,
  setHtml,
  slotName,
  statName,
  statValue,
  type Toast,
} from "./kit";

/** Bấm Phân giải lần đầu thì chờ xác nhận trong khoảng này. */
const ARM_MS = 2600;

/** Số chênh bay lên (lực chiến sau khi mặc, tháo, nâng cấp): xanh tăng, đỏ giảm. */
export function floatDelta(el: HTMLElement, text: string, up: boolean): void {
  el.textContent = text;
  el.className = `nst-eq-pdelta ${up ? "up" : "down"}`;
  void el.offsetWidth;
  el.classList.add("go");
}

/** Giá trị chỉ số chính ở một cấp (công thức trong ARCHITECTURE.md, Phase 3). */
function mainValue(m: { base: number; perLevel: number }, item: ItemInstance, level: number): number {
  return (m.base + m.perLevel * (level - 1)) * RARITY[item.rarity].statMul;
}

export function itemName(item: ItemInstance): string {
  const def = EQUIPS[item.defId];
  return def ? tData("equip", def.id, "name", def.name) : item.defId;
}

export class ItemDetail {
  readonly el: HTMLElement;
  private readonly info: HTMLElement;
  private readonly stats: HTMLElement;
  private readonly cmp: HTMLElement;
  private readonly flavor: HTMLElement;
  private readonly delta: HTMLElement;
  private readonly bEquip: HTMLButtonElement;
  private readonly bUp: HTMLButtonElement;
  private readonly bSalv: HTMLButtonElement;
  private readonly stopHold: () => void;
  private readonly meta: MetaApi;
  private readonly toast: Toast;
  private uid: number | null = null;
  private armed = false;
  private armTimer = 0;
  private lastLevel = 0;
  private color = "";

  constructor(parent: HTMLElement, meta: MetaApi, toast: Toast, onClose: () => void) {
    this.meta = meta;
    this.toast = toast;
    const el = document.createElement("div");
    el.className = "nst-eq-detail";
    el.innerHTML = `<div class="nst-eq-dhead"><div class="nst-eq-dinfo"></div>
        <button type="button" class="nst-eq-dclose">${ICON.close}</button></div>
      <div class="nst-eq-dscroll nst-eq-scroll"><div class="nst-eq-dstats"></div><div class="nst-eq-dcmp"></div><p class="nst-eq-flavor"></p></div>
      <div class="nst-eq-acts"><i class="nst-eq-pdelta" aria-hidden="true"></i>
        <button type="button" class="nst-eq-btn b-equip"></button>
        <button type="button" class="nst-eq-btn main b-up"></button>
        <button type="button" class="nst-eq-btn danger b-salv"></button>
      </div>`;
    const q = <T extends HTMLElement>(sel: string): T => el.querySelector(sel) as T;
    this.el = el;
    this.info = q(".nst-eq-dinfo");
    this.stats = q(".nst-eq-dstats");
    this.cmp = q(".nst-eq-dcmp");
    this.flavor = q(".nst-eq-flavor");
    this.delta = q(".nst-eq-pdelta");
    this.bEquip = q(".b-equip");
    this.bUp = q(".b-up");
    this.bSalv = q(".b-salv");
    const dclose = q<HTMLButtonElement>(".nst-eq-dclose");
    dclose.addEventListener("click", () => onClose());

    this.bEquip.addEventListener("click", () => this.toggleEquip());
    this.stopHold = holdRepeat(this.bUp, () => this.upgrade());
    this.bSalv.addEventListener("click", () => this.salvage(onClose));
    parent.appendChild(el);
  }

  get current(): number | null {
    return this.uid;
  }

  /** Lực chiến vừa đổi khi thẻ đang mở (thẻ che mất con số lực chiến ở cột trái). */
  flashPower(diff: number): void {
    floatDelta(this.delta, t("eq.powerDelta", { v: (diff > 0 ? "+" : "-") + fmtNum(Math.abs(diff), 0) }), diff > 0);
  }

  /** Đổi món đang xem (null là ẩn thẻ). */
  show(uid: number | null): void {
    if (uid !== this.uid) {
      this.disarm();
      this.stopHold();
      this.uid = uid;
      this.lastLevel = 0;
    }
    this.render();
  }

  render(): void {
    const item = this.uid === null ? undefined : this.meta.getItem(this.uid);
    const def = item ? EQUIPS[item.defId] : undefined;
    if (!item || !def) {
      this.el.classList.remove("on");
      return;
    }
    this.el.classList.add("on");
    const rar = RARITY[item.rarity];
    if (rar.color !== this.color) {
      this.color = rar.color;
      this.el.style.setProperty("--rc", rar.color);
    }
    const worn = this.meta.isEquipped(item.uid);
    const max = rar.maxLevel;
    const bump = this.lastLevel > 0 && item.level > this.lastLevel;
    this.lastLevel = item.level;
    this.el.classList.toggle("r-legend", item.rarity === "legend");
    setHtml(
      this.info,
      `<span class="nst-eq-orb big r-${item.rarity}${hasAura(item.rarity) ? ` ${AURA_HOST}` : ""}${bump ? " pop" : ""}" style="--rc:${rar.color}">${auraHtml(item.rarity, item.uid)}${itemArtHtml(def.id)}${SLOT_ICONS[def.slot]}</span>
      <div class="nst-eq-dtext">
        <div class="nst-eq-dname">${esc(tData("equip", def.id, "name", def.name))}</div>
        <div class="nst-eq-dsub"><span class="nst-eq-rar">${esc(rarityName(item.rarity))}</span>, ${esc(slotName(def.slot))}${
          worn ? `<span class="nst-eq-tag">${esc(t("eq.wearing"))}</span>` : ""
        }</div>
        <div class="nst-eq-dlv"><b class="${bump ? "bump" : ""}">${esc(t("eq.level", { lv: item.level, max }))}</b><span class="nst-eq-lvbar"><i style="width:${((item.level / max) * 100).toFixed(1)}%"></i></span></div>
      </div>`,
    );
    if (bump) {
      // Lên cấp: tia lửa và vòng sóng quanh ô (ô đã tự phồng bằng lớp .pop), mốc 5 cấp và cấp tối đa to hơn.
      const tier: UpgradeTier = item.level >= max ? "max" : item.level % 5 === 0 ? "milestone" : "tick";
      const orb = this.info.querySelector(".nst-eq-orb.big");
      if (orb) fxUpgrade(orb, rar.color, tier, false);
      playUi(tier === "max" ? "upgradeMax" : "upgrade", tier === "tick" ? 0.7 : 0.9);
    }

    // Chỉ số chính (kèm giá trị cấp kế) rồi chỉ số phụ.
    const canUp = item.level < max;
    const mainRow = (m: { stat: StatKey; base: number; perLevel: number }): string => {
      const now = mainValue(m, item, item.level);
      const nx = canUp ? `<span class="nx">${esc(t("eq.next", { v: statValue(m.stat, mainValue(m, item, item.level + 1)) }))}</span>` : "";
      return `<div class="nst-eq-drow main"><span class="k">${esc(statName(m.stat))}<i>${esc(t("eq.main"))}</i></span><b class="v">${statValue(m.stat, now)}</b>${nx}</div>`;
    };
    let html = mainRow(def.main);
    if (def.second) html += mainRow(def.second);
    if (item.subs.length > 0) html += `<div class="nst-eq-dsep"></div>`;
    for (const s of item.subs) {
      html += `<div class="nst-eq-drow"><span class="k">${esc(statName(s.stat))}</span><b class="v">${statValue(s.stat, s.value)}</b></div>`;
    }
    // Ánh khí: món hiện lên nhân vật thế nào và mốc sáng kế tiếp khi nâng cấp (glow.ts).
    html += glowHtml(item, def.slot, bump);
    setHtml(this.stats, html);
    setHtml(this.cmp, worn ? "" : this.compareHtml(item, def.slot));
    const fl = tData("equip", def.id, "flavor", def.flavor);
    if (this.flavor.textContent !== fl) this.flavor.textContent = fl;

    // Nút.
    setHtml(this.bEquip, `<span>${esc(t(worn ? "eq.unequip" : "eq.equip"))}</span>`);
    const cost = this.meta.upgradeCost(item.uid);
    const maxed = cost <= 0 || !canUp;
    const short = !maxed && this.meta.data.gold < cost;
    setHtml(
      this.bUp,
      maxed ? `<span>${esc(t("eq.maxed"))}</span>` : `<span>${esc(t("eq.upgrade"))}</span>${costHtml("gold", cost, short)}`,
    );
    this.bUp.classList.toggle("dim", maxed || short);
    const val = this.meta.salvageValue(item.uid);
    setHtml(
      this.bSalv,
      `<span>${esc(t(this.armed ? "eq.confirm" : "eq.salvage"))}</span>${costHtml("gold", val)}`,
    );
    this.bSalv.classList.toggle("dim", worn);
    this.bSalv.classList.toggle("armed", this.armed && !worn);
  }

  dispose(): void {
    this.stopHold();
    this.disarm();
    this.el.remove();
  }

  /** So sánh với món đang mặc cùng ô: từng chỉ số tăng giảm bao nhiêu và lực chiến đổi bao nhiêu. */
  private compareHtml(item: ItemInstance, slot: EquipSlot): string {
    const wornUid = this.meta.data.equipped[slot];
    const worn = wornUid === null ? undefined : this.meta.getItem(wornUid);
    const a: StatSheet = worn ? this.meta.itemSheet(worn) : {};
    const b = this.meta.itemSheet(item);
    let chips = "";
    for (const k of STAT_KEYS) {
      const d = (b[k] ?? 0) - (a[k] ?? 0);
      if (Math.abs(d) < 0.05 && !(k === "killHeal" && Math.abs(d) >= 0.005)) continue;
      chips += `<span class="nst-eq-delta ${d > 0 ? "up" : "down"}">${esc(statName(k))} <b>${statValue(k, d)}</b></span>`;
    }
    const dp = sheetPower(b) - sheetPower(a);
    const pw = dp === 0 ? "" : `<span class="nst-eq-delta pw ${dp > 0 ? "up" : "down"}">${ICON.power}${esc(t("eq.powerDelta", { v: (dp > 0 ? "+" : "-") + fmtNum(Math.abs(dp), 0) }))}</span>`;
    const title = worn ? t("eq.compare") : t("eq.compareEmpty");
    return `<div class="nst-eq-ctitle">${esc(title)}</div><div class="nst-eq-chips-flow">${pw}${chips || `<span class="nst-eq-delta">${esc(t("eq.noChange"))}</span>`}</div>`;
  }

  private toggleEquip(): void {
    const item = this.uid === null ? undefined : this.meta.getItem(this.uid);
    const def = item ? EQUIPS[item.defId] : undefined;
    if (!item || !def) return;
    this.disarm();
    const r = this.meta.isEquipped(item.uid) ? this.meta.unequip(def.slot) : this.meta.equip(item.uid);
    if (!r.ok) this.toast.show(failText(r));
  }

  private upgrade(): boolean {
    if (this.uid === null) return false;
    this.disarm();
    const r = this.meta.upgradeItem(this.uid);
    if (!r.ok) {
      this.toast.show(failText(r));
      return false;
    }
    return true;
  }

  private salvage(onClose: () => void): void {
    if (this.uid === null) return;
    const uid = this.uid;
    if (this.meta.isEquipped(uid)) {
      this.toast.show(t("campkit.fail.equipped"));
      return;
    }
    if (!this.armed) {
      this.armed = true;
      window.clearTimeout(this.armTimer);
      this.armTimer = window.setTimeout(() => {
        this.armed = false;
        this.render();
      }, ARM_MS);
      this.render();
      return;
    }
    this.disarm();
    const gold = this.meta.salvageValue(uid);
    const r = this.meta.salvageItem(uid);
    if (!r.ok) {
      this.toast.show(failText(r));
      this.render();
      return;
    }
    this.toast.show(t("eq.salvaged", { gold: fmtNum(gold, 0) }), "good");
    onClose();
  }

  private disarm(): void {
    window.clearTimeout(this.armTimer);
    this.armed = false;
  }
}

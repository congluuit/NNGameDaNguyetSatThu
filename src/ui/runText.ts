import "./i18n/strings";
import { CHAPTERS } from "../data/chapters";
import { EQUIPS, RARITY, SLOT_NAMES } from "../data/equipment";
import type { EquipSlot, ItemInstance, Rarity } from "../data/equipment";
import { STAT_INFO } from "../data/metaStats";
import type { StatKey } from "../data/metaStats";
import { REWARDS } from "../data/rewards";
import type { RewardCategory, RewardDef } from "../data/rewards";
import { STAGES, TRAITS } from "../data/stages";
import type { StarCondition } from "../data/stages";
import { SIM_HZ } from "../sim/core/constants";
import { t, tData } from "./i18n";
import { rewardIconSvg } from "./icons";

/** Chữ và định dạng dùng chung cho các phần ui. Mọi chuỗi đi qua t() hoặc tData() để đổi ngôn ngữ được. */

export function categoryLabel(cat: RewardCategory): string {
  return t(`run.cat.${cat}`);
}

export function getRewardDef(id: string): RewardDef | undefined {
  return REWARDS[id];
}

export function rewardName(def: RewardDef | undefined, id = ""): string {
  if (!def) return id;
  return tData("reward", def.id, "name", def.name);
}

/** Mô tả của cấp level (1 trở đi), quá bảng thì lấy dòng cuối. */
export function rewardDesc(def: RewardDef | undefined, level: number): string {
  if (!def || def.desc.length === 0) return "";
  const i = Math.max(0, Math.min(def.desc.length, level) - 1);
  return tData("reward", def.id, `desc${i + 1}`, def.desc[i] ?? "");
}

export function stageName(id: string): string {
  const s = STAGES[id];
  return s ? tData("stage", id, "name", s.name) : id;
}

export function traitName(id: string): string {
  const tr = TRAITS[id];
  return tr ? tData("trait", id, "name", tr.name) : id;
}

export function traitDesc(id: string): string {
  const tr = TRAITS[id];
  return tr ? tData("trait", id, "desc", tr.desc) : "";
}

export function chapterName(id: number): string {
  const c = CHAPTERS.find((x) => x.id === id);
  return c ? tData("chapter", String(id), "name", c.name) : String(id);
}

export function chapterBlurb(id: number): string {
  const c = CHAPTERS.find((x) => x.id === id);
  return c ? tData("chapter", String(id), "blurb", c.blurb) : "";
}

export function rarityName(r: Rarity): string {
  return tData("rarity", r, "name", RARITY[r]?.name ?? r);
}

export function slotName(s: EquipSlot): string {
  return tData("slot", s, "name", SLOT_NAMES[s] ?? s);
}

export function statName(k: StatKey): string {
  return tData("stat", k, "name", STAT_INFO[k]?.name ?? k);
}

/** Tên món đồ (bản dịch loại "equip" do nhánh ui trang bị đăng ký). */
export function itemName(item: ItemInstance): string {
  const def = EQUIPS[item.defId];
  return def ? tData("equip", def.id, "name", def.name) : item.defId;
}

export function itemSlot(item: ItemInstance): EquipSlot | undefined {
  return EQUIPS[item.defId]?.slot;
}

/** Khung biểu tượng tròn của phần thưởng, viền theo nhóm. */
export function rewardIconHtml(id: string, extraClass = ""): string {
  const def = REWARDS[id];
  const cat = def?.category ?? "stat";
  return `<span class="nst-rw-icon cat-${cat} ${extraClass}">${rewardIconSvg(id, cat)}</span>`;
}

/** Chấm cấp: owned chấm cũ (bạc), tới level là chấm mới (màu nhóm), còn lại tắt. */
export function levelDotsHtml(owned: number, level: number, max: number): string {
  let html = "";
  for (let i = 1; i <= Math.max(1, max); i++) {
    const cls = i <= owned ? "old" : i <= level ? "new" : "";
    html += `<i class="${cls}"></i>`;
  }
  return `<span class="nst-lv">${html}</span>`;
}

/** Tick sim ra chuỗi mm:ss. */
export function formatTicks(ticks: number): string {
  return formatSeconds(Math.max(0, ticks) / SIM_HZ);
}

export function formatSeconds(sec: number): string {
  const s = Math.floor(Math.max(0, sec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Điều kiện sao viết bằng lời. */
export function starText(c: StarCondition): string {
  switch (c.kind) {
    case "clear":
      return t("star.clear");
    case "time":
      return t("star.time", { t: formatSeconds(c.seconds) });
    case "damageTaken":
      return t("star.damage", { n: Math.round(c.max) });
  }
}

/** Số lớn gọn: 12 345 viết thành 12,3k (tiếng Anh 12.3k). */
export function compactNumber(n: number): string {
  const v = Math.round(n);
  if (Math.abs(v) < 10000) return String(v);
  const s = (v / 1000).toFixed(1);
  return `${t("num.decimal") === "," ? s.replace(".", ",") : s}k`;
}

/** Số có phân nhóm hàng nghìn: 12.345 (tiếng Việt), 12,345 (tiếng Anh). */
export function groupNumber(n: number): string {
  const v = Math.round(n);
  const sep = t("num.group");
  return String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, sep).replace(/^/, v < 0 ? "-" : "");
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

/**
 * Khối "Ánh khí" trong thẻ chi tiết món đồ: món này hiện lên nhân vật thế nào, bậc ánh sáng hiện tại (5 nấc),
 * mức sáng, mốc kế tiếp khi nâng cấp ("Cấp 18: hạt sáng tỏa từ lưỡi"). Vừa nâng qua mốc thì nấc mới chớp sáng
 * và hiện dòng mở khóa. Công thức trong src/data/gearLook.ts.
 */
import "./glow.css";
import { RARITY, type EquipSlot, type ItemInstance } from "../../../data/equipment";
import {
  ARMOR_STYLE,
  BOOT_STYLE,
  CHARM_STYLE,
  GLOVE_STYLE,
  GLOW_TIER_MAX,
  HELM_STYLE,
  WEAPON_STYLE,
  glowLevel,
  glowTier,
  nextGlowLevel,
} from "../../../data/gearLook";
import { registerStrings, t } from "../../i18n";
import { esc } from "./kit";

registerStrings("vi", {
  "eq.glow.title": "Ánh khí",
  "eq.glow.tier": "Bậc {n}/{max}",
  "eq.glow.next": "Cấp {lv}: {what}",
  "eq.glow.top": "Đã sáng rực nhất",
  "eq.glow.cap": "Cần món độ hiếm cao hơn để sáng hơn",
  "eq.glow.unlock": "Mở khóa: {what}",
  "eq.glow.look.weapon": "Trên nhân vật: màu lưỡi liềm và vệt chém",
  "eq.glow.look.armor": "Trên nhân vật: nhuộm áo, đai vải bay sau hông",
  "eq.glow.look.helm": "Trên nhân vật: màu tóc",
  "eq.glow.look.gloves": "Trên nhân vật: dấu ấn khi đánh trúng",
  "eq.glow.look.boots": "Trên nhân vật: dấu chân khi chạy",
  "eq.glow.look.charm": "Trên nhân vật: bùa treo bên hông",
  "eq.glow.weapon.1": "lưỡi ánh màu vũ khí",
  "eq.glow.weapon.2": "mạch sáng chạy dọc lưỡi",
  "eq.glow.weapon.3": "hạt sáng tỏa từ lưỡi",
  "eq.glow.weapon.4": "dải sáng quét theo lưỡi",
  "eq.glow.weapon.5": "vệt chém thêm quầng sáng",
  "eq.glow.armor.1": "viền đai vải phát sáng",
  "eq.glow.armor.2": "hoa văn áo phát sáng",
  "eq.glow.helm.2": "tóc ánh sáng",
  "eq.glow.charm.1": "bùa phát sáng",
  "eq.glow.charm.2": "bùa tỏa hạt sáng",
  "eq.glow.more": "ánh sáng mạnh hơn",
});

registerStrings("en", {
  "eq.glow.title": "Radiance",
  "eq.glow.tier": "Tier {n}/{max}",
  "eq.glow.next": "Level {lv}: {what}",
  "eq.glow.top": "Fully radiant",
  "eq.glow.cap": "Needs a rarer item to shine brighter",
  "eq.glow.unlock": "Unlocked: {what}",
  "eq.glow.look.weapon": "On your hero: blade color and slash trail",
  "eq.glow.look.armor": "On your hero: armor dye, sash trailing from the hips",
  "eq.glow.look.helm": "On your hero: hair color",
  "eq.glow.look.gloves": "On your hero: a mark on every hit",
  "eq.glow.look.boots": "On your hero: footprints while running",
  "eq.glow.look.charm": "On your hero: a charm hanging at the hip",
  "eq.glow.weapon.1": "blades take the weapon's sheen",
  "eq.glow.weapon.2": "light veins run along the blades",
  "eq.glow.weapon.3": "motes drift off the blades",
  "eq.glow.weapon.4": "glowing sweep follows the blades",
  "eq.glow.weapon.5": "slashes gain a halo",
  "eq.glow.armor.1": "sash edges glow",
  "eq.glow.armor.2": "armor patterns glow",
  "eq.glow.helm.2": "hair catches the light",
  "eq.glow.charm.1": "charm glows",
  "eq.glow.charm.2": "charm sheds motes",
  "eq.glow.more": "stronger glow",
});

/** Mô tả thứ mở ra ở một bậc của một ô (bậc không có gì riêng thì là "ánh sáng mạnh hơn"). */
function unlockText(slot: EquipSlot, tier: number): string {
  const key = `eq.glow.${slot}.${tier}`;
  const s = t(key);
  return s === key ? t("eq.glow.more") : s;
}

/** Màu ánh sáng đại diện của món (theo bảng kiểu dáng), dự phòng là màu độ hiếm. */
function glowColor(item: ItemInstance, slot: EquipSlot): string {
  switch (slot) {
    case "weapon":
      return WEAPON_STYLE[item.defId]?.glow ?? RARITY[item.rarity].color;
    case "armor":
      return ARMOR_STYLE[item.defId]?.trim ?? RARITY[item.rarity].color;
    case "helm":
      return HELM_STYLE[item.defId]?.glow ?? RARITY[item.rarity].color;
    case "gloves":
      return GLOVE_STYLE[item.defId]?.accent === "ink" ? RARITY[item.rarity].color : (GLOVE_STYLE[item.defId]?.color ?? RARITY[item.rarity].color);
    case "boots":
      return BOOT_STYLE[item.defId]?.print === "mud" ? "#c8a070" : (BOOT_STYLE[item.defId]?.color ?? RARITY[item.rarity].color);
    case "charm":
      return CHARM_STYLE[item.defId]?.glow ?? RARITY[item.rarity].color;
  }
}

/**
 * HTML khối Ánh khí. bumped: món vừa lên cấp (so với lần vẽ trước); nếu lần lên cấp đó vượt mốc bậc thì
 * nấc mới chớp sáng và hiện dòng mở khóa.
 */
export function glowHtml(item: ItemInstance, slot: EquipSlot, bumped: boolean): string {
  const glow = glowLevel(item.rarity, item.level);
  const tier = glowTier(glow);
  const before = bumped ? glowTier(glowLevel(item.rarity, item.level - 1)) : tier;
  const rose = tier > before;
  let pips = "";
  for (let i = 1; i <= GLOW_TIER_MAX; i++) {
    const cls = i <= tier ? (rose && i === tier ? "on new" : "on") : "";
    pips += `<i class="${cls}"></i>`;
  }
  const next = nextGlowLevel(item.rarity, item.level);
  let line: string;
  if (rose) line = `<div class="nst-eq-gnext up">${esc(t("eq.glow.unlock", { what: unlockText(slot, tier) }))}</div>`;
  else if (next) line = `<div class="nst-eq-gnext">${esc(t("eq.glow.next", { lv: next.level, what: unlockText(slot, next.tier) }))}</div>`;
  else line = `<div class="nst-eq-gnext dim">${esc(t(tier >= GLOW_TIER_MAX ? "eq.glow.top" : "eq.glow.cap"))}</div>`;
  return `<div class="nst-eq-glow${rose ? " rose" : ""}" style="--gc:${glowColor(item, slot)}">
    <div class="nst-eq-ghead"><span class="k">${esc(t("eq.glow.title"))}</span><span class="nst-eq-gpips">${pips}</span><b>${esc(
      t("eq.glow.tier", { n: tier, max: GLOW_TIER_MAX }),
    )}</b></div>
    <div class="nst-eq-gbar"><i style="width:${(glow * 100).toFixed(1)}%"></i></div>
    ${line}
    <div class="nst-eq-ghint">${esc(t(`eq.glow.look.${slot}`))}</div>
  </div>`;
}

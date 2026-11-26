/*
 * Bảng chuỗi của màn Trang bị và phần dùng chung với màn Nguyệt Ấn (khóa "campkit.*").
 * Kèm bản dịch tiếng Anh cho dữ liệu trang bị (tData loại "equip": name, flavor).
 */
import { EQUIP_LIST } from "../../../data/equipment";
import { registerStrings } from "../../i18n";

registerStrings("vi", {
  "campkit.close": "Đóng",
  "campkit.gold": "Vàng",
  "campkit.shard": "Mảnh ấn",
  "campkit.fail.notFound": "Không tìm thấy",
  "campkit.fail.notEnoughGold": "Không đủ vàng",
  "campkit.fail.notEnoughShard": "Không đủ mảnh ấn",
  "campkit.fail.maxLevel": "Đã đạt cấp tối đa",
  "campkit.fail.locked": "Chưa mở khóa",
  "campkit.fail.equipped": "Đang mặc, hãy tháo ra trước",
  "campkit.fail.alreadyClaimed": "Đã nhận rồi",
  "campkit.fail.notReached": "Chưa đạt điều kiện",
  "campkit.fail.badData": "Dữ liệu không hợp lệ",

  "eq.title": "Trang bị",
  "eq.power": "Lực chiến",
  "eq.bag": "Túi đồ",
  "eq.all": "Tất cả",
  "eq.stats": "Chỉ số tổng",
  "eq.noStats": "Chưa có chỉ số nào",
  "eq.emptyBag": "Túi trống",
  "eq.emptyFilter": "Không có món nào cho ô này",
  "eq.emptySlot": "Trống",
  "eq.level": "Cấp {lv}/{max}",
  "eq.wearing": "Đang mặc",
  "eq.main": "chính",
  "eq.next": "cấp kế {v}",
  "eq.compare": "So với món đang mặc",
  "eq.compareEmpty": "Ô này đang trống",
  "eq.powerDelta": "Lực chiến {v}",
  "eq.noChange": "Không đổi chỉ số",
  "eq.equip": "Mặc",
  "eq.unequip": "Tháo",
  "eq.upgrade": "Nâng cấp",
  "eq.maxed": "Đã tối đa",
  "eq.salvage": "Phân giải",
  "eq.confirm": "Chạm lần nữa",
  "eq.salvaged": "Đã phân giải, nhận {gold} vàng",
  "eq.slotEmptyHint": "Chưa mặc gì ở ô {slot}",
  "eq.closeDetail": "Đóng thẻ chi tiết",
  "eq.better": "mạnh hơn món đang mặc",
  "eq.betterInBag": "túi có món mạnh hơn",
});

registerStrings("en", {
  "campkit.close": "Close",
  "campkit.gold": "Gold",
  "campkit.shard": "Sigil shards",
  "campkit.fail.notFound": "Not found",
  "campkit.fail.notEnoughGold": "Not enough gold",
  "campkit.fail.notEnoughShard": "Not enough sigil shards",
  "campkit.fail.maxLevel": "Already at max level",
  "campkit.fail.locked": "Still locked",
  "campkit.fail.equipped": "Equipped, take it off first",
  "campkit.fail.alreadyClaimed": "Already claimed",
  "campkit.fail.notReached": "Requirement not met",
  "campkit.fail.badData": "Invalid data",

  "eq.title": "Equipment",
  "eq.power": "Power",
  "eq.bag": "Bag",
  "eq.all": "All",
  "eq.stats": "Total stats",
  "eq.noStats": "No stats yet",
  "eq.emptyBag": "Your bag is empty",
  "eq.emptyFilter": "No items for this slot",
  "eq.emptySlot": "Empty",
  "eq.level": "Lv {lv}/{max}",
  "eq.wearing": "Equipped",
  "eq.main": "main",
  "eq.next": "next {v}",
  "eq.compare": "Compared to equipped",
  "eq.compareEmpty": "This slot is empty",
  "eq.powerDelta": "Power {v}",
  "eq.noChange": "No stat change",
  "eq.equip": "Equip",
  "eq.unequip": "Unequip",
  "eq.upgrade": "Upgrade",
  "eq.maxed": "Maxed",
  "eq.salvage": "Salvage",
  "eq.confirm": "Tap again",
  "eq.salvaged": "Salvaged for {gold} gold",
  "eq.slotEmptyHint": "Nothing equipped in {slot}",
  "eq.closeDetail": "Close details",
  "eq.better": "stronger than equipped",
  "eq.betterInBag": "a stronger item is in the bag",
});

/** Bản dịch tiếng Anh của tên và dòng tả trang bị (khóa data.equip.<id>.name|flavor). */
const EQUIP_EN: Record<string, [string, string]> = {
  moonSickles: ["Moonshade Twin Sickles", "The curved pair every assassin of the guild is given."],
  bloodFangs: ["Blood Fang", "A serrated sickle that grows keener the more blood it drinks."],
  shadeHood: ["Nightshade Hood", "Hides half the face, and the breath along with it."],
  boneMask: ["Bone Mask", "Carved from the jaw of a beast from the Abyss."],
  nightMail: ["Nightwalker Mail", "Thin steel scales dyed black, they never catch the moon."],
  rootBark: ["Rootbark Coat", "Layers of pressed black root bark, tougher than it looks."],
  clawWraps: ["Claw Wraps", "Bound tight at the wrist so no cut ever strays."],
  inkGrips: ["Ink Grips", "Stained with sigil ink, they hold a sickle like a brush."],
  silentSteps: ["Silent Steps", "Soft leather soles that cross dry leaves without a sound."],
  marshBoots: ["Abyss Waders", "Heavy and sturdy, they never sink in the root mire."],
  moonShard: ["Broken Moon Shard", "It warms whenever blood is spilled nearby."],
  debtCoin: ["Blood Debt Coin", "The guild pays its wages in these. Nobody has collected yet."],
};

const en: Record<string, string> = {};
for (const def of EQUIP_LIST) {
  const tr = EQUIP_EN[def.id];
  if (!tr) continue;
  en[`data.equip.${def.id}.name`] = tr[0];
  en[`data.equip.${def.id}.flavor`] = tr[1];
}
registerStrings("en", en);

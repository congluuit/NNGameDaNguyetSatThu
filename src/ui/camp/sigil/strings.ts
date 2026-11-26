/*
 * Bảng chuỗi của màn cây Nguyệt Ấn, kèm bản dịch tiếng Anh cho tên nút ấn (tData "sigil") và tên nhánh
 * (tData "branch").
 */
import { registerStrings } from "../../i18n";

registerStrings("vi", {
  "sg.title": "Nguyệt Ấn",
  "sg.level": "Cấp {lv}/{max}",
  "sg.next": "cấp kế {v}",
  "sg.per": "{per} mỗi cấp",
  "sg.progress": "Đã khắc {n}/{m} nét",
  "sg.maxedToast": "{name} đã khắc trọn nét",
  "sg.nextCost": "Cấp kế cần",
  "sg.max": "Đã khắc trọn nét",
  "sg.requires": "Cần khắc trước: {names}",
  "sg.engrave": "Khắc ấn",
  "sg.branch": "Nhánh {name}",
  "sg.totalNone": "Chưa khắc nét nào",
  "sg.hint": "Chạm một nút ấn hoặc một nhánh để xem và khắc.",
  "sg.lore": "Ấn nào của hội cũng ăn dần ký ức người mang. Riêng Huyết Nguyệt Ấn không đòi ký ức, nó uống mạng kẻ bị giết để nuôi chủ.",
  "sg.loreTitle": "Huyết Nguyệt Ấn",
  "sg.engraved": "Khắc thành công",
  "sg.closeDetail": "Bỏ chọn",
  "sg.branches": "Nhánh ấn",
  "sg.effects": "Hiệu quả đang có",
});

registerStrings("en", {
  "sg.title": "Moon Sigil",
  "sg.level": "Lv {lv}/{max}",
  "sg.next": "next {v}",
  "sg.per": "{per} per level",
  "sg.progress": "Engraved {n}/{m}",
  "sg.maxedToast": "{name} fully engraved",
  "sg.nextCost": "Next level costs",
  "sg.max": "Fully engraved",
  "sg.requires": "Engrave first: {names}",
  "sg.engrave": "Engrave",
  "sg.branch": "{name} branch",
  "sg.totalNone": "Nothing engraved yet",
  "sg.hint": "Tap a node or a branch to inspect and engrave.",
  "sg.lore": "Every sigil of the guild slowly eats its bearer's memories. The Blood Moon Sigil alone asks for none: it drinks the lives of the slain to feed its master.",
  "sg.loreTitle": "Blood Moon Sigil",
  "sg.engraved": "Engraved",
  "sg.closeDetail": "Deselect",
  "sg.branches": "Branches",
  "sg.effects": "Active bonuses",
});

const SIGIL_EN: Record<string, string> = {
  core: "Blood Moon Sigil",
  atk1: "Keen Sickle",
  atk2: "Killer's Eye",
  atk3: "Soul Sever",
  atk4: "Thirsting Moon",
  def1: "Iron Hide",
  def2: "Slipping Shadow",
  def3: "Root Wall",
  vit1: "Bloodline",
  vit2: "Wolf Heart",
  vit3: "Unbroken Body",
  rec1: "Night Breath",
  rec2: "Blood Drinker",
  rec3: "Mending Moon",
  spc1: "Awakened Sigil",
  spc2: "Merchant's Eye",
  spc3: "Deep Eclipse",
};

const BRANCH_EN: Record<string, string> = {
  core: "Root",
  attack: "Offense",
  defense: "Defense",
  vitality: "Vitality",
  recovery: "Recovery",
  special: "Special",
};

const en: Record<string, string> = {};
for (const [id, name] of Object.entries(SIGIL_EN)) en[`data.sigil.${id}.name`] = name;
for (const [id, name] of Object.entries(BRANCH_EN)) en[`data.branch.${id}.name`] = name;
registerStrings("en", en);

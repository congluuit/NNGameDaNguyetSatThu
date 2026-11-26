/**
 * Phần thưởng trong lượt chơi (chọn 1 trong 3 sau mỗi phòng) và bảng hệ số PlayerMods mà sim đọc.
 * Ba nhóm: "variant" biến thể chiêu (cam), "orb" vòng nguyên tố (xanh), "stat" chỉ số (lục).
 * Mỗi phần thưởng có 3 cấp. Sim không lưu từng hiệu ứng mà tính lại toàn bộ PlayerMods từ bảng cấp
 * (computeMods) mỗi khi người chơi nhặt thêm, rồi gán vào PlayerEntity.mods.
 */

import type { MetaBonus } from "./metaStats";

export type RewardCategory = "variant" | "orb" | "stat";

export type OrbElement = "fire" | "ice" | "lightning" | "poison" | "shadow";

export interface OrbSlot {
  element: OrbElement;
  /** Cấp 1 đến 3. */
  level: number;
}

/** Hệ số cộng dồn từ mọi phần thưởng đã nhặt. Giá trị mặc định (defaultMods) là không có gì. */
export interface PlayerMods {
  // ---- chỉ số ----
  /** Cộng thẳng vào máu tối đa. */
  maxHpAdd: number;
  /** Nhân vào mọi sát thương người chơi gây ra (đòn, đạn, vòng nguyên tố, vụ nổ phân thân). */
  damageMul: number;
  /** Cộng vào tỉ lệ chí mạng (0 đến 1) và hệ số chí mạng. */
  critChanceAdd: number;
  critMultAdd: number;
  /** Nhân vào tốc độ đòn đánh thường (cộng dồn kiểu nhân với Huyết Nguyệt). */
  attackSpeedMul: number;
  moveSpeedMul: number;
  /** Nhân vào lượng nạp thanh Huyết Nguyệt. */
  gaugeGainMul: number;
  /** Nhân vào sát thương người chơi nhận. */
  damageTakenMul: number;
  /** Hồi máu mỗi lần giết quái. */
  healOnKill: number;

  // ---- biến thể chiêu ----
  /** Số sóng Nguyệt Trảm (1, 3 hoặc 5, tỏa quạt) và hệ số sát thương của các sóng bên. */
  crescentCount: number;
  crescentSideDamage: number;
  /** Ảnh Bộ để lại phân thân nổ ở điểm xuất phát: sát thương (0 là tắt). */
  dashBlastDamage: number;
  /** Thêm số lần lướt tích được và hệ số thời gian hồi lướt. */
  dashChargesAdd: number;
  dashRechargeMul: number;
  /** Truy Ảnh: thêm mục tiêu nối và hệ số sát thương. */
  pursuitTargetsAdd: number;
  pursuitDamageMul: number;
  /** Loạn Vũ: hệ số bán kính (cả vùng chém và vùng hút) và hệ số sát thương. */
  whirlRadiusMul: number;
  whirlDamageMul: number;
  /** Quái bị đánh dấu nhận thêm sát thương từ mọi nguồn (0.15 là +15%). */
  markDamageAdd: number;
  /** Cộng vào thưởng đâm lưng (COMBAT.backstabBonus). */
  backstabBonusAdd: number;
  /** Đòn 4 phóng thêm sóng "finisherWave": hệ số sát thương so với ProjectileDef (0 là tắt). */
  finisherWaveMul: number;
  /** Cộng giây vào thời gian Huyết Nguyệt Thực. */
  eclipseDurationAdd: number;

  /** Cộng vào REWARD_TUNING.healOnRoomClearPct (từ trang bị, cây Nguyệt Ấn). */
  roomHealAdd: number;

  // ---- vòng nguyên tố ----
  orbs: OrbSlot[];
}

export function defaultMods(): PlayerMods {
  return {
    maxHpAdd: 0,
    damageMul: 1,
    critChanceAdd: 0,
    critMultAdd: 0,
    attackSpeedMul: 1,
    moveSpeedMul: 1,
    gaugeGainMul: 1,
    damageTakenMul: 1,
    healOnKill: 0,
    crescentCount: 1,
    crescentSideDamage: 0,
    dashBlastDamage: 0,
    dashChargesAdd: 0,
    dashRechargeMul: 1,
    pursuitTargetsAdd: 0,
    pursuitDamageMul: 1,
    whirlRadiusMul: 1,
    whirlDamageMul: 1,
    markDamageAdd: 0,
    backstabBonusAdd: 0,
    finisherWaveMul: 0,
    eclipseDurationAdd: 0,
    roomHealAdd: 0,
    orbs: [],
  };
}

export interface RewardDef {
  id: string;
  category: RewardCategory;
  name: string;
  /** Mô tả ngắn cho từng cấp (phần tử 0 là cấp 1). */
  desc: string[];
  maxLevel: number;
  /** Trọng số khi rút ngẫu nhiên. */
  weight: number;
  /** Dùng ngay, không tính cấp (Hồi Sinh Lực). Chỉ đem ra khi thiếu lựa chọn. */
  instant?: boolean;
  /** Ghi hiệu ứng của cấp level (1 trở đi) vào mods. */
  apply(mods: PlayerMods, level: number): void;
}

/** Lấy phần tử theo cấp (cấp 1 là phần tử 0), quá bảng thì lấy phần tử cuối. */
function at(table: readonly number[], level: number): number {
  return table[Math.min(level, table.length) - 1] ?? 0;
}

function orb(element: OrbElement, name: string, desc: string[]): RewardDef {
  return {
    id: `orb_${element}`,
    category: "orb",
    name,
    desc,
    maxLevel: 3,
    weight: 0.7,
    apply: (m, lv) => {
      m.orbs.push({ element, level: lv });
    },
  };
}

/** Phần trăm hồi máu của "mend". */
export const MEND_HEAL_PCT = 0.3;

export const REWARD_LIST: RewardDef[] = [
  // ---------------------------------------------------------------- chỉ số (lục)
  {
    id: "vitality",
    category: "stat",
    name: "Huyết Khí",
    desc: ["Máu tối đa +25", "Máu tối đa +50", "Máu tối đa +80"],
    maxLevel: 3,
    weight: 1,
    apply: (m, lv) => {
      m.maxHpAdd += at([25, 50, 80], lv);
    },
  },
  {
    id: "edge",
    category: "stat",
    name: "Liêm Sắc",
    desc: ["Sát thương +10%", "Sát thương +20%", "Sát thương +32%"],
    maxLevel: 3,
    weight: 1,
    apply: (m, lv) => {
      m.damageMul *= 1 + at([0.1, 0.2, 0.32], lv);
    },
  },
  {
    id: "keenEye",
    category: "stat",
    name: "Nhãn Lực",
    desc: ["Chí mạng +10%", "Chí mạng +20%", "Chí mạng +30%"],
    maxLevel: 3,
    weight: 1,
    apply: (m, lv) => {
      m.critChanceAdd += at([0.1, 0.2, 0.3], lv);
    },
  },
  {
    id: "cruelty",
    category: "stat",
    name: "Tàn Nhẫn",
    desc: ["Sát thương chí mạng +25%", "Sát thương chí mạng +50%", "Sát thương chí mạng +80%"],
    maxLevel: 3,
    weight: 0.8,
    apply: (m, lv) => {
      m.critMultAdd += at([0.25, 0.5, 0.8], lv);
    },
  },
  {
    id: "swiftness",
    category: "stat",
    name: "Tật Phong",
    desc: ["Tốc đánh +8%", "Tốc đánh +16%", "Tốc đánh +24%"],
    maxLevel: 3,
    weight: 1,
    apply: (m, lv) => {
      m.attackSpeedMul *= 1 + at([0.08, 0.16, 0.24], lv);
    },
  },
  {
    id: "fleetFoot",
    category: "stat",
    name: "Khinh Thân",
    desc: ["Tốc chạy +7%", "Tốc chạy +14%", "Tốc chạy +21%"],
    maxLevel: 3,
    weight: 0.7,
    apply: (m, lv) => {
      m.moveSpeedMul *= 1 + at([0.07, 0.14, 0.21], lv);
    },
  },
  {
    id: "bloodthirst",
    category: "stat",
    name: "Khát Máu",
    desc: ["Giết quái hồi 1 máu", "Giết quái hồi 2 máu", "Giết quái hồi 3 máu"],
    maxLevel: 3,
    weight: 0.9,
    apply: (m, lv) => {
      m.healOnKill += at([1, 2, 3], lv);
    },
  },
  {
    id: "moonHunger",
    category: "stat",
    name: "Nguyệt Cơ",
    desc: ["Nạp Huyết Nguyệt +20%", "Nạp Huyết Nguyệt +40%", "Nạp Huyết Nguyệt +60%"],
    maxLevel: 3,
    weight: 0.8,
    apply: (m, lv) => {
      m.gaugeGainMul *= 1 + at([0.2, 0.4, 0.6], lv);
    },
  },
  {
    id: "ironSkin",
    category: "stat",
    name: "Thiết Bì",
    desc: ["Sát thương nhận vào -8%", "Sát thương nhận vào -15%", "Sát thương nhận vào -22%"],
    maxLevel: 3,
    weight: 0.9,
    apply: (m, lv) => {
      m.damageTakenMul *= 1 - at([0.08, 0.15, 0.22], lv);
    },
  },

  // ---------------------------------------------------------------- biến thể chiêu (cam)
  {
    id: "crescentSplit",
    category: "variant",
    name: "Tam Nguyệt Trảm",
    desc: [
      "Nguyệt Trảm tách 3 sóng, sóng bên gây 40%",
      "Nguyệt Trảm tách 3 sóng, sóng bên gây 65%",
      "Nguyệt Trảm tách 5 sóng, sóng bên gây 65%",
    ],
    maxLevel: 3,
    weight: 0.9,
    apply: (m, lv) => {
      m.crescentCount = lv >= 3 ? 5 : 3;
      m.crescentSideDamage = lv >= 2 ? 0.65 : 0.4;
    },
  },
  {
    id: "afterimage",
    category: "variant",
    name: "Ảnh Phân Thân",
    desc: [
      "Ảnh Bộ để lại phân thân nổ gây 30",
      "Ảnh Bộ để lại phân thân nổ gây 50",
      "Ảnh Bộ để lại phân thân nổ gây 75",
    ],
    maxLevel: 3,
    weight: 0.9,
    apply: (m, lv) => {
      m.dashBlastDamage = at([30, 50, 75], lv);
    },
  },
  {
    id: "shadowStep",
    category: "variant",
    name: "Liên Ảnh Bộ",
    desc: ["Thêm 1 lần lướt", "Thêm 1 lần lướt, hồi lướt nhanh hơn 20%", "Thêm 2 lần lướt, hồi lướt nhanh hơn 20%"],
    maxLevel: 3,
    weight: 0.8,
    apply: (m, lv) => {
      m.dashChargesAdd = lv >= 3 ? 2 : 1;
      m.dashRechargeMul = lv >= 2 ? 0.8 : 1;
    },
  },
  {
    id: "pursuitChain",
    category: "variant",
    name: "Truy Ảnh Liên Hoàn",
    desc: [
      "Truy Ảnh nối thêm 1 mục tiêu, sát thương +10%",
      "Truy Ảnh nối thêm 2 mục tiêu, sát thương +20%",
      "Truy Ảnh nối thêm 3 mục tiêu, sát thương +30%",
    ],
    maxLevel: 3,
    weight: 0.8,
    apply: (m, lv) => {
      m.pursuitTargetsAdd = lv;
      m.pursuitDamageMul = 1 + 0.1 * lv;
    },
  },
  {
    id: "whirlStorm",
    category: "variant",
    name: "Cuồng Phong Vũ",
    desc: [
      "Loạn Vũ rộng hơn 15%, sát thương +20%",
      "Loạn Vũ rộng hơn 30%, sát thương +40%",
      "Loạn Vũ rộng hơn 45%, sát thương +60%",
    ],
    maxLevel: 3,
    weight: 0.8,
    apply: (m, lv) => {
      m.whirlRadiusMul = 1 + 0.15 * lv;
      m.whirlDamageMul = 1 + 0.2 * lv;
    },
  },
  {
    id: "executioner",
    category: "variant",
    name: "Hành Hình",
    desc: [
      "Quái bị đánh dấu nhận thêm 15% sát thương",
      "Quái bị đánh dấu nhận thêm 30% sát thương",
      "Quái bị đánh dấu nhận thêm 45% sát thương",
    ],
    maxLevel: 3,
    weight: 0.8,
    apply: (m, lv) => {
      m.markDamageAdd = 0.15 * lv;
    },
  },
  {
    id: "backstabber",
    category: "variant",
    name: "Ám Sát",
    desc: ["Đâm lưng thêm 20%", "Đâm lưng thêm 40%", "Đâm lưng thêm 60%"],
    maxLevel: 3,
    weight: 0.8,
    apply: (m, lv) => {
      m.backstabBonusAdd = 0.2 * lv;
    },
  },
  {
    id: "finisherWave",
    category: "variant",
    name: "Liêm Phong",
    desc: [
      "Đòn thứ tư phóng một sóng kiếm (60%)",
      "Đòn thứ tư phóng một sóng kiếm (100%)",
      "Đòn thứ tư phóng một sóng kiếm (140%)",
    ],
    maxLevel: 3,
    weight: 0.9,
    apply: (m, lv) => {
      m.finisherWaveMul = at([0.6, 1, 1.4], lv);
    },
  },
  {
    id: "longEclipse",
    category: "variant",
    name: "Trường Thực",
    desc: ["Huyết Nguyệt Thực dài thêm 2 giây", "Huyết Nguyệt Thực dài thêm 4 giây", "Huyết Nguyệt Thực dài thêm 6 giây"],
    maxLevel: 3,
    weight: 0.6,
    apply: (m, lv) => {
      m.eclipseDurationAdd = 2 * lv;
    },
  },

  // ---------------------------------------------------------------- vòng nguyên tố (xanh)
  orb("fire", "Hỏa Luân", [
    "Cầu lửa bay quanh người, gây 13 mỗi lần chạm",
    "Cầu lửa gây 19 mỗi lần chạm",
    "Cầu lửa gây 26 mỗi lần chạm",
  ]),
  orb("ice", "Băng Luân", [
    "Cầu băng gây 10 và làm chậm 30% trong 2 giây",
    "Cầu băng gây 14 và làm chậm 40% trong 2,5 giây",
    "Cầu băng gây 19 và làm chậm 50% trong 3 giây",
  ]),
  orb("lightning", "Lôi Luân", [
    "Cầu sét gây 9, nhảy sang 1 quái gần đó",
    "Cầu sét gây 13, nhảy sang 2 quái gần đó",
    "Cầu sét gây 18, nhảy sang 3 quái gần đó",
  ]),
  orb("poison", "Độc Luân", [
    "Cầu độc gây 5 và rút 5 máu mỗi giây trong 3 giây",
    "Cầu độc gây 7 và rút 8 máu mỗi giây trong 3 giây",
    "Cầu độc gây 9 và rút 12 máu mỗi giây trong 3 giây",
  ]),
  orb("shadow", "Ảnh Luân", [
    "Cầu bóng tối gây 8 và đánh dấu quái",
    "Cầu bóng tối gây 12 và đánh dấu quái",
    "Cầu bóng tối gây 17 và đánh dấu quái",
  ]),

  // ---------------------------------------------------------------- dùng ngay
  {
    id: "mend",
    category: "stat",
    name: "Hồi Sinh Lực",
    desc: ["Hồi ngay 30% máu tối đa"],
    maxLevel: 1,
    weight: 0,
    instant: true,
    apply: () => {},
  },
];

export const REWARDS: Record<string, RewardDef> = Object.fromEntries(REWARD_LIST.map((r) => [r.id, r]));

export function getReward(id: string): RewardDef | undefined {
  return REWARDS[id];
}

/** Thông số một cấp của vòng nguyên tố. */
export interface OrbLevel {
  damage: number;
  /** Băng: tỉ lệ làm chậm (0.3 là chậm 30%) và thời gian, giây. */
  slow: number;
  slowSec: number;
  /** Sét: số quái nhảy thêm. */
  chains: number;
  /** Độc: máu rút mỗi giây và thời gian, giây. */
  poisonDps: number;
  poisonSec: number;
  /** Bóng tối: đánh dấu mục tiêu. */
  mark: boolean;
}

function orbLevel(damage: number, extra: Partial<OrbLevel> = {}): OrbLevel {
  return { damage, slow: 0, slowSec: 0, chains: 0, poisonDps: 0, poisonSec: 0, mark: false, ...extra };
}

/** Phần tử 0 là cấp 1. Sim đọc mỗi tick, sửa trực tiếp được. */
export const ORBS: Record<OrbElement, OrbLevel[]> = {
  fire: [orbLevel(13), orbLevel(19), orbLevel(26)],
  ice: [
    orbLevel(10, { slow: 0.3, slowSec: 2 }),
    orbLevel(14, { slow: 0.4, slowSec: 2.5 }),
    orbLevel(19, { slow: 0.5, slowSec: 3 }),
  ],
  lightning: [orbLevel(9, { chains: 1 }), orbLevel(13, { chains: 2 }), orbLevel(18, { chains: 3 })],
  poison: [
    orbLevel(5, { poisonDps: 5, poisonSec: 3 }),
    orbLevel(7, { poisonDps: 8, poisonSec: 3 }),
    orbLevel(9, { poisonDps: 12, poisonSec: 3 }),
  ],
  shadow: [orbLevel(8, { mark: true }), orbLevel(12, { mark: true }), orbLevel(17, { mark: true })],
};

/** Hằng số chung của vòng nguyên tố và các biến thể chiêu. */
export const REWARD_TUNING = {
  /** Bán kính quỹ đạo, bán kính chạm của cầu, tốc độ quay (độ mỗi giây). */
  orbOrbitRadius: 2.3,
  orbRadius: 0.55,
  orbSpeedDeg: 150,
  /** Một cầu chạm lại cùng một quái sau khoảng này, giây. */
  orbRehitSec: 0.8,
  /** Sét: tầm nhảy và hệ số sát thương của tia nhảy. */
  chainRange: 4.5,
  chainDamageMul: 0.6,
  /** Phân thân nổ: bán kính và độ trễ, giây. */
  dashBlastRadius: 2.6,
  dashBlastDelaySec: 0.45,
  /** Góc lệch giữa các sóng Nguyệt Trảm khi tách, độ. */
  crescentSpreadDeg: 16,
  /** Hồi máu sau mỗi phòng thường, tính theo máu tối đa. */
  healOnRoomClearPct: 0.08,
};

/** Tính lại toàn bộ hệ số từ bảng cấp các phần thưởng đã nhặt. Duyệt theo thứ tự REWARD_LIST. */
export function computeMods(levels: Readonly<Record<string, number>>, bonus?: MetaBonus | null): PlayerMods {
  const mods = defaultMods();
  // Thưởng ngoài trận (trang bị, cây Nguyệt Ấn) là giá trị khởi đầu, phần thưởng trong lượt cộng tiếp lên trên.
  if (bonus) {
    mods.maxHpAdd = bonus.maxHpAdd;
    mods.damageMul = bonus.damageMul;
    mods.critChanceAdd = bonus.critChanceAdd;
    mods.critMultAdd = bonus.critMultAdd;
    mods.damageTakenMul = bonus.damageTakenMul;
    mods.gaugeGainMul = bonus.gaugeGainMul;
    mods.moveSpeedMul = bonus.moveSpeedMul;
    mods.healOnKill = bonus.healOnKill;
    mods.roomHealAdd = bonus.roomHealAdd;
  }
  for (const r of REWARD_LIST) {
    const lv = levels[r.id] ?? 0;
    if (lv > 0 && !r.instant) r.apply(mods, Math.min(lv, r.maxLevel));
  }
  return mods;
}

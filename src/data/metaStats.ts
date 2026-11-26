/**
 * Chỉ số ngoài trận (trang bị, cây Nguyệt Ấn). Mọi nguồn cộng vào một bảng StatSheet theo khóa StatKey,
 * rồi đổi thành MetaBonus để đưa vào lượt chơi (PlayerSlot.bonus, xem computeMods trong rewards.ts).
 * Đơn vị: khóa kết thúc bằng "Pct" là phần trăm (5 nghĩa là 5%), còn lại là số tuyệt đối.
 */

export type StatKey =
  | "hp" // máu tối đa
  | "dmgPct" // sát thương
  | "critPct" // tỉ lệ chí mạng
  | "critDmgPct" // sát thương chí mạng
  | "drPct" // giảm sát thương nhận vào
  | "gaugePct" // nạp Huyết Nguyệt
  | "movePct" // tốc chạy
  | "killHeal" // hồi máu mỗi lần giết quái
  | "roomHealPct" // hồi thêm sau mỗi phòng, theo máu tối đa
  | "goldPct"; // vàng nhận được

export type StatSheet = Partial<Record<StatKey, number>>;

export const STAT_KEYS: StatKey[] = [
  "hp",
  "dmgPct",
  "critPct",
  "critDmgPct",
  "drPct",
  "gaugePct",
  "movePct",
  "killHeal",
  "roomHealPct",
  "goldPct",
];

/** Tên hiển thị tiếng Việt và cách ghi số của từng chỉ số (ui dịch qua i18n khóa "stat.<khóa>"). */
export const STAT_INFO: Record<StatKey, { name: string; unit: "" | "%" }> = {
  hp: { name: "Máu", unit: "" },
  dmgPct: { name: "Sát thương", unit: "%" },
  critPct: { name: "Chí mạng", unit: "%" },
  critDmgPct: { name: "Sát thương chí mạng", unit: "%" },
  drPct: { name: "Giảm sát thương", unit: "%" },
  gaugePct: { name: "Nạp Huyết Nguyệt", unit: "%" },
  movePct: { name: "Tốc chạy", unit: "%" },
  killHeal: { name: "Hồi máu khi hạ quái", unit: "" },
  roomHealPct: { name: "Hồi máu sau phòng", unit: "%" },
  goldPct: { name: "Vàng nhận được", unit: "%" },
};

/**
 * Thưởng ngoài trận đưa vào lượt chơi. Sim dùng làm giá trị khởi đầu của PlayerMods trước khi cộng phần
 * thưởng trong lượt. Object thuần, có trong snapshot (RunPlayerState.bonus).
 */
export interface MetaBonus {
  maxHpAdd: number;
  damageMul: number;
  critChanceAdd: number;
  critMultAdd: number;
  damageTakenMul: number;
  gaugeGainMul: number;
  moveSpeedMul: number;
  healOnKill: number;
  /** Cộng vào REWARD_TUNING.healOnRoomClearPct (0.02 là thêm 2% máu tối đa). */
  roomHealAdd: number;
  /** Chỉ dùng ngoài trận khi tính vàng thưởng, sim không đọc. */
  goldMul: number;
}

export function emptyBonus(): MetaBonus {
  return {
    maxHpAdd: 0,
    damageMul: 1,
    critChanceAdd: 0,
    critMultAdd: 0,
    damageTakenMul: 1,
    gaugeGainMul: 1,
    moveSpeedMul: 1,
    healOnKill: 0,
    roomHealAdd: 0,
    goldMul: 1,
  };
}

/** Trần của các chỉ số dễ phá game khi cộng dồn. */
export const STAT_CAPS: Partial<Record<StatKey, number>> = {
  critPct: 60,
  drPct: 50,
  movePct: 30,
};

/** Đổi bảng chỉ số cộng dồn thành MetaBonus (có áp trần). */
export function sheetToBonus(sheet: StatSheet): MetaBonus {
  const v = (k: StatKey): number => {
    const raw = sheet[k] ?? 0;
    const cap = STAT_CAPS[k];
    return cap === undefined ? raw : Math.min(raw, cap);
  };
  return {
    maxHpAdd: Math.round(v("hp")),
    damageMul: 1 + v("dmgPct") / 100,
    critChanceAdd: v("critPct") / 100,
    critMultAdd: v("critDmgPct") / 100,
    damageTakenMul: 1 - v("drPct") / 100,
    gaugeGainMul: 1 + v("gaugePct") / 100,
    moveSpeedMul: 1 + v("movePct") / 100,
    healOnKill: v("killHeal"),
    roomHealAdd: v("roomHealPct") / 100,
    goldMul: 1 + v("goldPct") / 100,
  };
}

/** Cộng b vào a (sửa a tại chỗ), trả về a. */
export function addSheet(a: StatSheet, b: StatSheet, scale = 1): StatSheet {
  for (const k of STAT_KEYS) {
    const x = b[k];
    if (x) a[k] = (a[k] ?? 0) + x * scale;
  }
  return a;
}

/**
 * Lực chiến: một con số gộp để người chơi so sánh nhanh. Trọng số chọn sao cho 1% sát thương xấp xỉ
 * 6 máu, đủ dùng để hiển thị, không dùng trong luật chơi.
 */
export const POWER_WEIGHTS: Record<StatKey, number> = {
  hp: 1,
  dmgPct: 6,
  critPct: 5,
  critDmgPct: 2,
  drPct: 6,
  gaugePct: 1.5,
  movePct: 3,
  killHeal: 20,
  roomHealPct: 8,
  goldPct: 0,
};

export function sheetPower(sheet: StatSheet): number {
  let p = 0;
  for (const k of STAT_KEYS) p += (sheet[k] ?? 0) * POWER_WEIGHTS[k];
  return Math.round(p);
}

/**
 * Chỉ số quái. Sim đọc lại MỖI TICK (tốc độ, thời gian đòn, vùng trúng...), nên bảng chỉnh trực tiếp
 * sửa số ở đây là có hiệu lực ngay. Riêng máu tối đa và giáp tối đa chỉ đọc lúc quái sinh ra.
 * Thời gian tính bằng giây, sim tự đổi sang tick.
 */
import type { HitShape } from "../sim/core/events";

/**
 * Một đòn của quái. Luôn đi qua ba pha: windup (gồng, có vạch báo), strike (gây sát thương), recover (thu đòn).
 */
export interface EnemyAttack {
  windup: number;
  strike: number;
  recover: number;
  /** Bắt đầu ra đòn khi mục tiêu ở trong khoảng cách này (tâm tới tâm). */
  range: number;
  /** Nghỉ sau khi thu đòn xong, giây. */
  cooldown: number;
  /** Hình vạch báo vẽ trên đất trong pha windup. */
  telegraph: HitShape;
  /** Vùng trúng trong pha strike, tính theo vị trí và hướng nhìn hiện tại của quái. */
  shape: HitShape;
  damage: number;
  /** Vận tốc đẩy lùi người chơi, mét mỗi giây. */
  knockback: number;
  hitstop: number;
  weight: 0 | 1 | 2;
  /** Phần đầu của windup (0 đến 1) quái còn xoay theo mục tiêu. Sau đó khóa hướng để người chơi né. */
  track: number;
  /** Lao tới với vận tốc này trong pha strike (xông thẳng), 0 là đứng yên. */
  lungeSpeed: number;
  /** Bắn đạn loại này (khóa trong PROJECTILES) khi vào pha strike, "" là đòn cận chiến. */
  projectile: string;

  // ---- Phase 4: các trường không bắt buộc, quái cũ không khai thì hành vi như trước ----
  /** Số viên mỗi lần bắn (mặc định 1) và độ xòe tổng, độ. Các viên chia đều trong cung spreadDeg quanh hướng nhìn. */
  projectileCount?: number;
  spreadDeg?: number;
  /** Đặt bẫy lúc vào pha strike (src/sim/run/hazards.ts). */
  hazard?: AttackHazard;
  /**
   * Nhảy vồ: điểm rơi chốt lúc hết phần track của windup (track 0 là chốt ngay lúc bắt đầu gồng).
   * Vạch báo đặt tại điểm rơi (không gắn theo quái), phát lúc chốt. Trong pha strike quái bay tới điểm rơi,
   * hết strike thì chạm đất và gây sát thương theo shape tại chỗ đáp.
   */
  leap?: boolean;
  /** Xong pha strike thì quái tự chết (không tính là người chơi giết, vẫn tính dọn phòng). */
  selfDestruct?: boolean;
  /** Lúc bắt đầu windup dịch chuyển tới sau lưng mục tiêu, cách behind mét (phát sự kiện blink). */
  blink?: { behind: number };
  /** Ra đòn liên tiếp chừng này lần (mặc định 1). repeat2 dùng thay khi boss đã sang giai đoạn 2. */
  repeat?: number;
  repeat2?: number;
  /** Đòn đặc biệt của boss (src/sim/enemy/boss.ts), chạy lúc vào và lúc hết pha strike. */
  special?: BossSpecial;
}

/**
 * Kiểu hành vi di chuyển và chọn đòn.
 *   caster: giữ khoảng cách như shooter nhưng không cần quay mặt mới ra đòn (đòn đặt bẫy).
 *   exploder: chạy thẳng tới, vào tầm thì ra đòn (thường là tự nổ).
 *   leaper: đi tới, vào tầm thì nhảy vồ.
 */
export type EnemyAi = "dummy" | "swarm" | "shooter" | "charger" | "elite" | "boss" | "caster" | "exploder" | "leaper";

/** Thông số một bẫy quái đặt xuống (src/sim/run/hazards.ts). Bẫy luôn nhắm đội người chơi. */
export interface BossHazard {
  /** Khóa hình ảnh của bẫy ("slam", "root", "spore", "crystal", "tide"...). */
  kind: string;
  radius: number;
  damage: number;
  knockback: number;
  hitstop: number;
  weight: 0 | 1 | 2;
}

/** Bẫy gắn với một đòn. Thời gian tính bằng giây. */
export interface AttackHazard extends BossHazard {
  /** Trễ từ lúc đặt (vào pha strike) tới lúc nổ. */
  delay: number;
  /** "self": tâm tại chỗ quái. "target": tâm tại vị trí mục tiêu chốt lúc hết phần track của windup. */
  at: "self" | "target";
  /** Số bẫy (mặc định 1). Không có line: bẫy đầu ở tâm, các bẫy sau lệch ngẫu nhiên [offsetMin, offsetMax] mét. */
  count?: number;
  offsetMin?: number;
  offsetMax?: number;
  /**
   * Hàng bẫy từ quái chạy về phía tâm: bẫy thứ i (từ 0) cách quái step * (i + 1) mét,
   * nổ sau delay + i * stepDelay giây (sóng chạy).
   */
  line?: { step: number; stepDelay: number };
}

/** Đòn đặc biệt của boss. Số đi kèm "1" là giai đoạn 1, "2" là giai đoạn 2. */
export type BossSpecial =
  /** Mưa bẫy: bẫy đầu dưới chân mục tiêu (lúc vào strike), các bẫy sau lệch ngẫu nhiên. Số bẫy bằng độ dài mảng delays. */
  | (BossHazard & {
      type: "hazardRain";
      delays1: number[];
      delays2: number[];
      offsetMin: number;
      offsetMax: number;
    })
  /** Gọi quái quanh boss, cách [distMin, distMax] mét. Không gọi khi số quái thường còn sống >= cap. */
  | {
      type: "summon";
      archetype: string;
      count: number;
      /** Giai đoạn 2 gọi thêm loại này. */
      extraArchetype2: string;
      extraCount2: number;
      distMin: number;
      distMax: number;
      cap: number;
      /** Nghỉ riêng của đòn gọi quái, giây. */
      cooldown: number;
    }
  /**
   * Loạt đạn: "ring" tỏa đều 360 độ bắt đầu từ hướng nhìn, "fan" xòe spreadDeg độ quanh hướng nhìn.
   * volleys 2 thì bắn thêm loạt hai lúc hết pha strike, lệch nửa bước góc.
   */
  | {
      type: "ring" | "fan";
      projectile: string;
      count1: number;
      count2: number;
      spreadDeg: number;
      volleys1: number;
      volleys2: number;
    };

/**
 * Số liệu riêng của boss (AI "boss", src/sim/enemy/boss.ts). Thời gian tính bằng giây.
 * Khóa đòn trong kịch bản là khóa trong EnemyStats.attacks, cộng thêm từ khóa "auto".
 * Đòn đặc biệt (mưa bẫy, gọi quái, vòng đạn, quạt đạn) khai trong trường special của từng đòn.
 */
export interface BossTuning {
  /** Điểm sinh gợi ý: x = 0, z = halfSize * spawnZRatio (giữa nửa trên của phòng). */
  spawnZRatio: number;
  /** Máu còn bằng hoặc dưới tỉ lệ này (so với máu tối đa) thì sang giai đoạn 2, chỉ một lần. */
  phase2HpRatio: number;
  /** Giai đoạn 2: hệ số tốc độ chạy và hệ số thời gian nghỉ sau mỗi đòn. */
  phase2: { speedMul: number; cooldownMul: number };
  /** Đi tới mục tiêu tới khi khoảng cách (tâm tới tâm) còn chừng này thì đứng lại. */
  approachStop: number;
  /**
   * Kịch bản đòn từng giai đoạn, lặp vòng. "auto" là chọn theo khoảng cách: đòn đầu tiên trong autoPick
   * có tầm phủ tới mục tiêu. Khóa đòn cụ thể mà tầm không tới (hoặc gọi quái bị chặn) cũng rơi về "auto".
   */
  script1: string[];
  script2: string[];
  autoPick: string[];
  /** Đòn gầm lúc chuyển giai đoạn (khóa trong attacks) và bẫy đẩy lùi đặt quanh boss lúc bắt đầu gầm. */
  roarAttack: string;
  roarBlast: BossHazard & { delay: number };
}

export interface EnemyStats {
  ai: EnemyAi;
  radius: number;
  moveSpeed: number;
  maxHp: number;
  mass: number;
  /** Tốc độ xoay người, độ mỗi giây. Xoay chậm thì dễ bị đâm lưng sau khi lướt qua. */
  turnSpeedDeg: number;
  /** Giáp cứng tối đa (0 là không có giáp). */
  armor: number;
  /** Giây từ lúc vỡ giáp tới lúc giáp hồi đầy. */
  armorRegenSec: number;
  /** Choáng khi vỡ giáp, giây. */
  armorBreakStaggerSec: number;
  /** Hệ số thời gian choáng và hệ số đẩy lùi khi trúng đòn (không giáp). */
  staggerScale: number;
  knockbackScale: number;
  /** Phải xin attack token mới được ra đòn (bầy đàn). */
  usesToken: boolean;
  /** Bán kính vòng chờ quanh người chơi khi chưa có token. */
  orbitRadius: number;
  /** Khoảng cách muốn giữ với người chơi (bắn xa). 0 là không giữ. */
  keepMin: number;
  keepMax: number;
  attacks: Record<string, EnemyAttack>;
  /** Chỉ có ở boss. */
  boss?: BossTuning;
  /**
   * Khiên trước mặt: đòn tới từ trong cung arcDeg trước mặt chỉ ăn damageMul sát thương, không đẩy, không choáng
   * (sự kiện hit báo armored = true). Đòn từ sau lưng ăn đủ. Vỡ giáp hoặc đang choáng thì khiên không tác dụng.
   */
  frontGuard?: { arcDeg: number; damageMul: number };
  /** Bẫy đặt tại chỗ khi quái chết vì bị giết (không tính tự hủy). */
  deathBurst?: BossHazard & { delay: number };
}

const NO_SHAPE: HitShape = { kind: "circle", radius: 0, forward: 0 };

/** Dựng một đòn từ các trường cần khai, phần còn lại lấy mặc định (không sát thương quanh thân, không lao, không đạn). */
function attack(
  o: Pick<EnemyAttack, "windup" | "strike" | "recover" | "range" | "cooldown" | "telegraph"> & Partial<EnemyAttack>,
): EnemyAttack {
  return {
    shape: NO_SHAPE,
    damage: 0,
    knockback: 0,
    hitstop: 0,
    weight: 1,
    track: 0,
    lungeSpeed: 0,
    projectile: "",
    ...o,
  };
}

/** Dựng chỉ số quái từ các trường cần khai, phần còn lại lấy mặc định của quái thường không giáp. */
function enemy(
  o: Pick<EnemyStats, "ai" | "radius" | "moveSpeed" | "maxHp" | "mass" | "turnSpeedDeg" | "attacks"> & Partial<EnemyStats>,
): EnemyStats {
  return {
    armor: 0,
    armorRegenSec: 0,
    armorBreakStaggerSec: 0,
    staggerScale: 1,
    knockbackScale: 1,
    usesToken: false,
    orbitRadius: 0,
    keepMin: 0,
    keepMax: 0,
    ...o,
  };
}

// Không dùng "as const" để bảng chỉnh trực tiếp sửa được số.
export const ENEMIES = {
  /** Bù nhìn đứng yên để thử đánh. */
  dummy: {
    ai: "dummy",
    radius: 0.6,
    moveSpeed: 0,
    maxHp: 200,
    mass: 4,
    turnSpeedDeg: 0,
    armor: 0,
    armorRegenSec: 0,
    armorBreakStaggerSec: 0,
    staggerScale: 1,
    knockbackScale: 0,
    usesToken: false,
    orbitRadius: 0,
    keepMin: 0,
    keepMax: 0,
    attacks: {},
  },
  /** Bầy đàn cận chiến: chạy tới cắn, máu ít. */
  swarm: {
    ai: "swarm",
    radius: 0.45,
    moveSpeed: 4.2,
    maxHp: 46,
    mass: 1,
    turnSpeedDeg: 540,
    armor: 0,
    armorRegenSec: 0,
    armorBreakStaggerSec: 0,
    staggerScale: 1,
    knockbackScale: 1,
    usesToken: true,
    orbitRadius: 3.4,
    keepMin: 0,
    keepMax: 0,
    attacks: {
      bite: {
        windup: 0.45,
        strike: 0.12,
        recover: 0.55,
        range: 1.4,
        cooldown: 0.6,
        telegraph: { kind: "arc", radius: 1.4, angleDeg: 100 },
        shape: { kind: "arc", radius: 1.4, angleDeg: 100 },
        damage: 6,
        knockback: 3,
        hitstop: 0.04,
        weight: 0,
        track: 0.5,
        lungeSpeed: 0,
        projectile: "",
      },
    },
  },
  /** Bắn xa: giữ khoảng cách, bắn đạn chậm. */
  shooter: {
    ai: "shooter",
    radius: 0.45,
    moveSpeed: 3.2,
    maxHp: 60,
    mass: 1.2,
    turnSpeedDeg: 360,
    armor: 0,
    armorRegenSec: 0,
    armorBreakStaggerSec: 0,
    staggerScale: 1,
    knockbackScale: 1,
    usesToken: false,
    orbitRadius: 0,
    keepMin: 5.5,
    keepMax: 9,
    attacks: {
      shot: {
        windup: 0.75,
        strike: 0.1,
        recover: 0.55,
        range: 11,
        cooldown: 2.2,
        telegraph: { kind: "rect", length: 11, width: 0.6 },
        shape: NO_SHAPE,
        damage: 0,
        knockback: 0,
        hitstop: 0,
        weight: 1,
        track: 0.8,
        lungeSpeed: 0,
        projectile: "bolt",
      },
    },
  },
  /** Xông thẳng: gồng 1 giây có vạch báo dài rồi lao tới, thu đòn lâu. */
  charger: {
    ai: "charger",
    radius: 0.6,
    moveSpeed: 3.4,
    maxHp: 150,
    mass: 3,
    turnSpeedDeg: 240,
    armor: 0,
    armorRegenSec: 0,
    armorBreakStaggerSec: 0,
    staggerScale: 0.6,
    knockbackScale: 0.6,
    usesToken: false,
    orbitRadius: 0,
    keepMin: 0,
    keepMax: 0,
    attacks: {
      charge: {
        windup: 1.0,
        strike: 0.45,
        recover: 1.3,
        range: 8,
        cooldown: 1.5,
        telegraph: { kind: "rect", length: 9.5, width: 1.4 },
        shape: { kind: "circle", radius: 0.9, forward: 0.4 },
        damage: 18,
        knockback: 9,
        hitstop: 0.08,
        weight: 2,
        track: 0.75,
        lungeSpeed: 20,
        projectile: "",
      },
    },
  },
  /** Tinh anh: máu nhiều, giáp cứng, hai đòn. */
  elite: {
    ai: "elite",
    radius: 0.9,
    moveSpeed: 2.6,
    maxHp: 900,
    mass: 8,
    turnSpeedDeg: 150,
    armor: 120,
    armorRegenSec: 7,
    armorBreakStaggerSec: 2.5,
    staggerScale: 0.5,
    knockbackScale: 0.35,
    usesToken: false,
    orbitRadius: 0,
    keepMin: 0,
    keepMax: 0,
    attacks: {
      sweep: {
        windup: 0.8,
        strike: 0.18,
        recover: 0.7,
        range: 3.0,
        cooldown: 1.0,
        telegraph: { kind: "arc", radius: 3.4, angleDeg: 170 },
        shape: { kind: "arc", radius: 3.4, angleDeg: 170 },
        damage: 20,
        knockback: 7,
        hitstop: 0.08,
        weight: 2,
        track: 0.6,
        lungeSpeed: 0,
        projectile: "",
      },
      slam: {
        windup: 1.1,
        strike: 0.15,
        recover: 1.0,
        range: 3.6,
        cooldown: 1.2,
        telegraph: { kind: "circle", radius: 3, forward: 1.5 },
        shape: { kind: "circle", radius: 3, forward: 1.5 },
        damage: 28,
        knockback: 10,
        hitstop: 0.1,
        weight: 2,
        track: 0.5,
        lungeSpeed: 0,
        projectile: "",
      },
    },
  },
  /**
   * Boss chapter 1, Mộc Ma canh cổng: cây ma khổng lồ, hai giai đoạn. Không choáng, không bị đẩy,
   * chỉ khựng khi vỡ giáp. Đòn đặc biệt (slamRain, summon, thornRing, roar) không có vùng trúng quanh thân,
   * phần chạy nằm ở src/sim/enemy/boss.ts, số liệu ở trường special của từng đòn và khối boss bên dưới.
   */
  boss: {
    ai: "boss",
    radius: 1.6,
    moveSpeed: 2.2,
    maxHp: 3600,
    mass: 30,
    turnSpeedDeg: 120,
    armor: 250,
    armorRegenSec: 10,
    armorBreakStaggerSec: 3,
    staggerScale: 0,
    knockbackScale: 0,
    usesToken: false,
    orbitRadius: 0,
    keepMin: 0,
    keepMax: 0,
    attacks: {
      /** Quét rễ hình cung trước mặt. */
      sweep: {
        windup: 0.9,
        strike: 0.2,
        recover: 0.8,
        range: 3.8,
        cooldown: 0.7,
        telegraph: { kind: "arc", radius: 4.2, angleDeg: 180 },
        shape: { kind: "arc", radius: 4.2, angleDeg: 180 },
        damage: 22,
        knockback: 8,
        hitstop: 0.08,
        weight: 2,
        track: 0.6,
        lungeSpeed: 0,
        projectile: "",
      },
      /** Rễ đâm thẳng một đường dài. */
      rootLine: {
        windup: 1.0,
        strike: 0.2,
        recover: 0.9,
        range: 11,
        cooldown: 0.8,
        telegraph: { kind: "rect", length: 12, width: 2 },
        shape: { kind: "rect", length: 12, width: 2 },
        damage: 24,
        knockback: 7,
        hitstop: 0.08,
        weight: 2,
        track: 0.7,
        lungeSpeed: 0,
        projectile: "",
      },
      /** Đập đất từ xa: đặt bẫy quanh mục tiêu lúc vào strike. */
      slamRain: {
        windup: 0.8,
        strike: 0.3,
        recover: 0.9,
        range: 40,
        cooldown: 0.9,
        telegraph: { kind: "circle", radius: 2.2, forward: 0 },
        shape: NO_SHAPE,
        damage: 0,
        knockback: 0,
        hitstop: 0,
        weight: 2,
        track: 0,
        lungeSpeed: 0,
        projectile: "",
        special: {
          type: "hazardRain",
          kind: "slam",
          radius: 2.4,
          damage: 20,
          knockback: 6,
          hitstop: 0.08,
          weight: 2,
          delays1: [0.9, 1.2, 1.5],
          delays2: [0.9, 1.1, 1.3, 1.5, 1.7],
          offsetMin: 2.5,
          offsetMax: 4.5,
        },
      },
      /** Gọi quái quanh thân lúc vào strike. */
      summon: {
        windup: 1.0,
        strike: 0.3,
        recover: 0.8,
        range: 40,
        cooldown: 0.6,
        telegraph: { kind: "circle", radius: 4, forward: 0 },
        shape: NO_SHAPE,
        damage: 0,
        knockback: 0,
        hitstop: 0,
        weight: 0,
        track: 0,
        lungeSpeed: 0,
        projectile: "",
        special: {
          type: "summon",
          archetype: "swarm",
          count: 4,
          extraArchetype2: "shooter",
          extraCount2: 1,
          distMin: 3,
          distMax: 4,
          cap: 8,
          cooldown: 16,
        },
      },
      /** Gầm chuyển giai đoạn. Không nằm trong kịch bản, chỉ dùng một lần lúc máu xuống mốc. */
      roar: {
        windup: 0.5,
        strike: 0.4,
        recover: 0.5,
        range: 0,
        cooldown: 0.5,
        telegraph: { kind: "circle", radius: 6, forward: 0 },
        shape: NO_SHAPE,
        damage: 0,
        knockback: 0,
        hitstop: 0,
        weight: 2,
        track: 0,
        lungeSpeed: 0,
        projectile: "",
      },
      /** Giai đoạn 2: bắn vòng gai, loạt một lúc vào strike, loạt hai lúc hết strike. */
      thornRing: {
        windup: 0.8,
        strike: 0.5,
        recover: 0.8,
        range: 9,
        cooldown: 0.7,
        telegraph: { kind: "circle", radius: 3, forward: 0 },
        shape: NO_SHAPE,
        damage: 0,
        knockback: 0,
        hitstop: 0,
        weight: 1,
        track: 0,
        lungeSpeed: 0,
        projectile: "",
        special: { type: "ring", projectile: "thorn", count1: 12, count2: 12, spreadDeg: 360, volleys1: 2, volleys2: 2 },
      },
      /** Giai đoạn 2: xông thẳng như charger, thân to hơn. */
      charge: {
        windup: 1.0,
        strike: 0.5,
        recover: 1.2,
        range: 12,
        cooldown: 0.8,
        telegraph: { kind: "rect", length: 11, width: 3.2 },
        shape: { kind: "circle", radius: 2, forward: 1 },
        damage: 28,
        knockback: 11,
        hitstop: 0.1,
        weight: 2,
        track: 0.75,
        lungeSpeed: 22,
        projectile: "",
      },
    },
    boss: {
      spawnZRatio: 0.5,
      phase2HpRatio: 0.5,
      phase2: { speedMul: 1.25, cooldownMul: 0.7 },
      approachStop: 2.6,
      script1: ["auto", "auto", "slamRain", "auto", "summon", "rootLine", "auto", "slamRain"],
      script2: ["auto", "thornRing", "charge", "auto", "slamRain", "summon", "auto", "charge", "thornRing", "slamRain"],
      autoPick: ["sweep", "rootLine", "slamRain"],
      roarAttack: "roar",
      roarBlast: { kind: "slam", radius: 6, damage: 18, knockback: 12, hitstop: 0.08, weight: 2, delay: 1.0 },
    },
  },

  // ================================================================ Phase 4: chapter 1 bổ sung

  /** Nấm Nổ: chạy tới, gồng rồi nổ vòng tròn quanh thân, tự hủy. */
  spore: enemy({
    ai: "exploder",
    radius: 0.5,
    moveSpeed: 4.6,
    maxHp: 40,
    mass: 1,
    turnSpeedDeg: 540,
    attacks: {
      burst: attack({
        windup: 0.7,
        strike: 0.1,
        recover: 0.1,
        range: 1.8,
        cooldown: 0,
        telegraph: { kind: "circle", radius: 2.6, forward: 0 },
        weight: 1,
        // track > 0 để vạch báo đi theo thân (bị đẩy lùi trong lúc gồng thì vòng nổ đi theo).
        track: 0.1,
        hazard: { kind: "spore", radius: 2.6, delay: 0.1, damage: 22, knockback: 7, hitstop: 0.06, weight: 1, at: "self" },
        selfDestruct: true,
      }),
    },
  }),

  // ================================================================ Phase 4: chapter 2 Hang Tinh Thể

  /** Nhện Tinh Thể: bầy đàn nhanh, cắn nhẹ. */
  crawler: enemy({
    ai: "swarm",
    radius: 0.4,
    moveSpeed: 5.2,
    maxHp: 34,
    mass: 0.8,
    turnSpeedDeg: 600,
    usesToken: true,
    orbitRadius: 3.0,
    attacks: {
      bite: attack({
        windup: 0.35,
        strike: 0.1,
        recover: 0.4,
        range: 1.3,
        cooldown: 0.5,
        telegraph: { kind: "arc", radius: 1.3, angleDeg: 100 },
        shape: { kind: "arc", radius: 1.3, angleDeg: 100 },
        damage: 5,
        knockback: 2,
        hitstop: 0.03,
        weight: 0,
        track: 0.5,
      }),
    },
  }),
  /** Tinh Linh Vỡ: bắn 3 mảnh tinh thể xòe. */
  shardling: enemy({
    ai: "shooter",
    radius: 0.45,
    moveSpeed: 3.0,
    maxHp: 70,
    mass: 1.2,
    turnSpeedDeg: 360,
    keepMin: 6,
    keepMax: 9.5,
    attacks: {
      shot: attack({
        windup: 0.8,
        strike: 0.1,
        recover: 0.6,
        range: 11,
        cooldown: 2.6,
        telegraph: { kind: "arc", radius: 10, angleDeg: 34 },
        weight: 1,
        track: 0.75,
        projectile: "shard",
        projectileCount: 3,
        spreadDeg: 30,
      }),
    },
  }),
  /** Thú Vồ: nhảy vồ tới chỗ người chơi, vòng báo đặt tại điểm rơi. */
  leaper: enemy({
    ai: "leaper",
    radius: 0.6,
    moveSpeed: 3.8,
    maxHp: 110,
    mass: 2,
    turnSpeedDeg: 300,
    staggerScale: 0.8,
    knockbackScale: 0.8,
    attacks: {
      pounce: attack({
        windup: 0.8,
        strike: 0.45,
        recover: 0.8,
        range: 7.5,
        cooldown: 2.0,
        telegraph: { kind: "circle", radius: 2.0, forward: 0 },
        shape: { kind: "circle", radius: 2.0, forward: 0 },
        damage: 16,
        knockback: 8,
        hitstop: 0.08,
        weight: 2,
        track: 0,
        leap: true,
      }),
    },
  }),
  /** Thạch Nhân: nặng, chậm, có giáp, đập đất và quét. */
  golem: enemy({
    ai: "elite",
    radius: 1.0,
    moveSpeed: 2.2,
    maxHp: 320,
    mass: 10,
    turnSpeedDeg: 120,
    armor: 60,
    armorRegenSec: 6,
    armorBreakStaggerSec: 2,
    staggerScale: 0.5,
    knockbackScale: 0.3,
    attacks: {
      slam: attack({
        windup: 1.1,
        strike: 0.15,
        recover: 0.9,
        range: 3.2,
        cooldown: 1.4,
        telegraph: { kind: "circle", radius: 3, forward: 1.2 },
        shape: { kind: "circle", radius: 3, forward: 1.2 },
        damage: 24,
        knockback: 9,
        hitstop: 0.1,
        weight: 2,
        track: 0.5,
      }),
      sweep: attack({
        windup: 0.8,
        strike: 0.18,
        recover: 0.7,
        range: 2.6,
        cooldown: 1.2,
        telegraph: { kind: "arc", radius: 3.0, angleDeg: 150 },
        shape: { kind: "arc", radius: 3.0, angleDeg: 150 },
        damage: 16,
        knockback: 6,
        hitstop: 0.08,
        weight: 2,
        track: 0.6,
      }),
    },
  }),
  /** Thầy Địa Mạch: giữ khoảng cách, đặt gai tinh thể quanh chỗ người chơi đứng. */
  geomancer: enemy({
    ai: "caster",
    radius: 0.45,
    moveSpeed: 3.0,
    maxHp: 80,
    mass: 1.2,
    turnSpeedDeg: 360,
    keepMin: 6,
    keepMax: 9,
    attacks: {
      spikes: attack({
        windup: 0.7,
        strike: 0.2,
        recover: 0.7,
        range: 12,
        cooldown: 3.2,
        telegraph: { kind: "circle", radius: 1.2, forward: 0 },
        weight: 1,
        track: 0.7,
        hazard: {
          kind: "crystal",
          radius: 1.6,
          delay: 1.0,
          damage: 14,
          knockback: 4,
          hitstop: 0.06,
          weight: 1,
          at: "target",
          count: 3,
          offsetMin: 1.8,
          offsetMax: 3.0,
        },
      }),
    },
  }),
  /** Tinh Vệ: kỵ sĩ tinh thể, quét, quạt mảnh tinh thể, nhảy đập. */
  elite2: enemy({
    ai: "elite",
    radius: 0.9,
    moveSpeed: 2.8,
    maxHp: 1300,
    mass: 8,
    turnSpeedDeg: 160,
    armor: 160,
    armorRegenSec: 7,
    armorBreakStaggerSec: 2.5,
    staggerScale: 0.5,
    knockbackScale: 0.35,
    attacks: {
      sweep: attack({
        windup: 0.8,
        strike: 0.18,
        recover: 0.7,
        range: 3.0,
        cooldown: 1.0,
        telegraph: { kind: "arc", radius: 3.4, angleDeg: 170 },
        shape: { kind: "arc", radius: 3.4, angleDeg: 170 },
        damage: 22,
        knockback: 7,
        hitstop: 0.08,
        weight: 2,
        track: 0.6,
      }),
      shardFan: attack({
        windup: 0.8,
        strike: 0.1,
        recover: 0.7,
        range: 10,
        cooldown: 1.4,
        telegraph: { kind: "arc", radius: 9, angleDeg: 56 },
        weight: 1,
        track: 0.7,
        projectile: "shard",
        projectileCount: 5,
        spreadDeg: 48,
      }),
      leapSlam: attack({
        windup: 0.9,
        strike: 0.5,
        recover: 1.0,
        range: 9,
        cooldown: 1.6,
        telegraph: { kind: "circle", radius: 3.2, forward: 0 },
        shape: { kind: "circle", radius: 3.2, forward: 0 },
        damage: 26,
        knockback: 10,
        hitstop: 0.1,
        weight: 2,
        track: 0,
        leap: true,
      }),
    },
  }),
  /**
   * Boss chapter 2, Ảnh Sát Vô Danh: sát thủ người, nhanh, ít giáp. Dịch chuyển ra sau lưng, phi dao,
   * lao liên tiếp. Giai đoạn 2 phi hai loạt dao và lao ba lần.
   */
  boss2: enemy({
    ai: "boss",
    radius: 0.8,
    moveSpeed: 4.6,
    maxHp: 4200,
    mass: 20,
    turnSpeedDeg: 400,
    armor: 120,
    armorRegenSec: 8,
    armorBreakStaggerSec: 2.5,
    staggerScale: 0,
    knockbackScale: 0,
    attacks: {
      /** Chém cung nhanh trước mặt. */
      slash: attack({
        windup: 0.45,
        strike: 0.15,
        recover: 0.45,
        range: 2.6,
        cooldown: 0.4,
        telegraph: { kind: "arc", radius: 3.0, angleDeg: 140 },
        shape: { kind: "arc", radius: 3.0, angleDeg: 140 },
        damage: 18,
        knockback: 6,
        hitstop: 0.07,
        weight: 1,
        track: 0.6,
      }),
      /** Dịch chuyển ra sau lưng mục tiêu rồi chém. */
      shadowStep: attack({
        windup: 0.55,
        strike: 0.15,
        recover: 0.6,
        range: 16,
        cooldown: 0.6,
        telegraph: { kind: "arc", radius: 3.2, angleDeg: 150 },
        shape: { kind: "arc", radius: 3.2, angleDeg: 150 },
        damage: 24,
        knockback: 8,
        hitstop: 0.08,
        weight: 2,
        track: 0.4,
        blink: { behind: 2.2 },
      }),
      /** Phi quạt dao. Giai đoạn 2: 7 dao, hai loạt. */
      knifeFan: attack({
        windup: 0.6,
        strike: 0.3,
        recover: 0.6,
        range: 14,
        cooldown: 0.6,
        telegraph: { kind: "arc", radius: 10, angleDeg: 60 },
        weight: 1,
        track: 0.75,
        special: { type: "fan", projectile: "knife", count1: 5, count2: 7, spreadDeg: 50, volleys1: 1, volleys2: 2 },
      }),
      /** Lao thẳng. Giai đoạn 2 lao ba lần liên tiếp. */
      dashStrike: attack({
        windup: 0.6,
        strike: 0.32,
        recover: 0.45,
        range: 11,
        cooldown: 0.6,
        telegraph: { kind: "rect", length: 9, width: 1.6 },
        shape: { kind: "circle", radius: 1.2, forward: 0.5 },
        damage: 20,
        knockback: 8,
        hitstop: 0.07,
        weight: 2,
        track: 0.75,
        lungeSpeed: 24,
        repeat2: 3,
      }),
      /** Mưa bóng chém dưới chân mục tiêu. */
      shadowRain: attack({
        windup: 0.6,
        strike: 0.3,
        recover: 0.7,
        range: 40,
        cooldown: 0.8,
        telegraph: { kind: "circle", radius: 2, forward: 0 },
        weight: 2,
        special: {
          type: "hazardRain",
          kind: "shadow",
          radius: 2.0,
          damage: 18,
          knockback: 5,
          hitstop: 0.06,
          weight: 2,
          delays1: [0.8, 1.05, 1.3],
          delays2: [0.7, 0.9, 1.1, 1.3, 1.5],
          offsetMin: 2,
          offsetMax: 4,
        },
      }),
      /** Gọi nhện tinh thể, giai đoạn 2 thêm thú vồ. */
      summon: attack({
        windup: 0.8,
        strike: 0.3,
        recover: 0.6,
        range: 40,
        cooldown: 0.5,
        telegraph: { kind: "circle", radius: 3.5, forward: 0 },
        weight: 0,
        special: {
          type: "summon",
          archetype: "crawler",
          count: 4,
          extraArchetype2: "leaper",
          extraCount2: 1,
          distMin: 3,
          distMax: 4.5,
          cap: 8,
          cooldown: 18,
        },
      }),
      /** Gầm chuyển giai đoạn. */
      roar: attack({
        windup: 0.5,
        strike: 0.4,
        recover: 0.5,
        range: 0,
        cooldown: 0.5,
        telegraph: { kind: "circle", radius: 5, forward: 0 },
        weight: 2,
      }),
    },
    boss: {
      spawnZRatio: 0.5,
      phase2HpRatio: 0.5,
      phase2: { speedMul: 1.15, cooldownMul: 0.7 },
      approachStop: 2.0,
      script1: ["auto", "knifeFan", "auto", "shadowStep", "dashStrike", "auto", "shadowRain", "summon", "auto", "shadowStep"],
      script2: [
        "shadowStep", "auto", "dashStrike", "knifeFan", "auto", "shadowRain", "summon", "shadowStep", "auto", "dashStrike", "knifeFan",
      ],
      autoPick: ["slash", "dashStrike", "knifeFan", "shadowRain"],
      roarAttack: "roar",
      roarBlast: { kind: "shadow", radius: 5, damage: 14, knockback: 12, hitstop: 0.08, weight: 2, delay: 0.9 },
    },
  }),

  // ================================================================ Phase 4: chapter 3 Thành Chìm

  /** Xác Chìm: bầy đàn chậm hơn, cắn đau hơn. */
  drowned: enemy({
    ai: "swarm",
    radius: 0.45,
    moveSpeed: 3.6,
    maxHp: 60,
    mass: 1.3,
    turnSpeedDeg: 420,
    usesToken: true,
    orbitRadius: 3.2,
    attacks: {
      bite: attack({
        windup: 0.5,
        strike: 0.12,
        recover: 0.6,
        range: 1.4,
        cooldown: 0.7,
        telegraph: { kind: "arc", radius: 1.4, angleDeg: 100 },
        shape: { kind: "arc", radius: 1.4, angleDeg: 100 },
        damage: 9,
        knockback: 3,
        hitstop: 0.04,
        weight: 0,
        track: 0.5,
      }),
    },
  }),
  /** Lính Lao: phóng lao nhanh, xa, vạch báo dài. */
  harpooner: enemy({
    ai: "shooter",
    radius: 0.45,
    moveSpeed: 3.0,
    maxHp: 80,
    mass: 1.3,
    turnSpeedDeg: 320,
    keepMin: 7,
    keepMax: 11,
    attacks: {
      throw: attack({
        windup: 0.9,
        strike: 0.1,
        recover: 0.6,
        range: 13,
        cooldown: 2.8,
        telegraph: { kind: "rect", length: 14, width: 0.6 },
        weight: 1,
        track: 0.75,
        projectile: "harpoon",
      }),
    },
  }),
  /** Vệ Binh Khiên: khiên chặn phía trước, xoay chậm, phải đánh sau lưng. */
  shieldGuard: enemy({
    ai: "elite",
    radius: 0.6,
    moveSpeed: 2.8,
    maxHp: 180,
    mass: 4,
    turnSpeedDeg: 160,
    staggerScale: 0.7,
    knockbackScale: 0.6,
    frontGuard: { arcDeg: 140, damageMul: 0.2 },
    attacks: {
      shieldBash: attack({
        windup: 0.7,
        strike: 0.15,
        recover: 0.7,
        range: 1.9,
        cooldown: 1.2,
        telegraph: { kind: "arc", radius: 2.0, angleDeg: 110 },
        shape: { kind: "arc", radius: 2.0, angleDeg: 110 },
        damage: 14,
        knockback: 7,
        hitstop: 0.07,
        weight: 1,
        track: 0.6,
      }),
    },
  }),
  /** Xác Trương: chậm, tới gần thì nổ to. Bị giết thì vẫn nổ nhỏ. */
  bloater: enemy({
    ai: "exploder",
    radius: 0.8,
    moveSpeed: 2.8,
    maxHp: 140,
    mass: 5,
    turnSpeedDeg: 240,
    staggerScale: 0.6,
    knockbackScale: 0.5,
    deathBurst: { kind: "bloat", radius: 2.4, damage: 16, knockback: 6, hitstop: 0.06, weight: 1, delay: 0.7 },
    attacks: {
      burst: attack({
        windup: 1.0,
        strike: 0.12,
        recover: 0.1,
        range: 2.2,
        cooldown: 0,
        telegraph: { kind: "circle", radius: 3.4, forward: 0 },
        weight: 2,
        track: 0.1,
        hazard: { kind: "bloat", radius: 3.4, delay: 0.12, damage: 30, knockback: 10, hitstop: 0.1, weight: 2, at: "self" },
        selfDestruct: true,
      }),
    },
  }),
  /** Kẻ Gọi Triều: giữ khoảng cách, gọi hàng sóng nước chạy về phía người chơi. */
  tidecaller: enemy({
    ai: "caster",
    radius: 0.5,
    moveSpeed: 2.8,
    maxHp: 90,
    mass: 1.4,
    turnSpeedDeg: 300,
    keepMin: 7,
    keepMax: 10,
    attacks: {
      tide: attack({
        windup: 0.8,
        strike: 0.3,
        recover: 0.8,
        range: 12,
        cooldown: 3.5,
        telegraph: { kind: "rect", length: 9.6, width: 3 },
        weight: 1,
        track: 0.7,
        hazard: {
          kind: "tide",
          radius: 1.5,
          delay: 0.6,
          damage: 14,
          knockback: 6,
          hitstop: 0.06,
          weight: 1,
          at: "target",
          count: 4,
          line: { step: 2.4, stepDelay: 0.15 },
        },
      }),
    },
  }),
  /** Đội Trưởng Gác Thành: khiên và giáo, có khiên trước mặt. */
  elite3: enemy({
    ai: "elite",
    radius: 0.95,
    moveSpeed: 2.5,
    maxHp: 1700,
    mass: 9,
    turnSpeedDeg: 130,
    armor: 200,
    armorRegenSec: 8,
    armorBreakStaggerSec: 2.5,
    staggerScale: 0.5,
    knockbackScale: 0.3,
    frontGuard: { arcDeg: 120, damageMul: 0.4 },
    attacks: {
      sweep: attack({
        windup: 0.85,
        strike: 0.18,
        recover: 0.75,
        range: 3.2,
        cooldown: 1.0,
        telegraph: { kind: "arc", radius: 3.6, angleDeg: 160 },
        shape: { kind: "arc", radius: 3.6, angleDeg: 160 },
        damage: 22,
        knockback: 7,
        hitstop: 0.08,
        weight: 2,
        track: 0.6,
      }),
      thrust: attack({
        windup: 0.85,
        strike: 0.2,
        recover: 0.8,
        range: 6.5,
        cooldown: 1.2,
        telegraph: { kind: "rect", length: 7, width: 1.6 },
        shape: { kind: "rect", length: 7, width: 1.6 },
        damage: 26,
        knockback: 9,
        hitstop: 0.09,
        weight: 2,
        track: 0.7,
      }),
      tideSlam: attack({
        windup: 0.9,
        strike: 0.3,
        recover: 0.9,
        range: 12,
        cooldown: 1.8,
        telegraph: { kind: "circle", radius: 2.2, forward: 0 },
        weight: 2,
        track: 0.6,
        hazard: {
          kind: "tide",
          radius: 1.8,
          delay: 0.9,
          damage: 20,
          knockback: 7,
          hitstop: 0.07,
          weight: 2,
          at: "target",
          count: 3,
          offsetMin: 2,
          offsetMax: 3.2,
        },
      }),
    },
  }),
  /**
   * Boss chapter 3, Người Canh Thành: kỵ sĩ khổng lồ giáp nặng, kích dài. Khiên trước mặt chặn phần lớn sát thương,
   * phải vòng ra sau lưng. Gọi sóng nước, đập đất, rung chuông bắn vòng cầu nước.
   */
  boss3: enemy({
    ai: "boss",
    radius: 1.8,
    moveSpeed: 1.9,
    maxHp: 5200,
    mass: 40,
    turnSpeedDeg: 90,
    armor: 320,
    armorRegenSec: 10,
    armorBreakStaggerSec: 3,
    staggerScale: 0,
    knockbackScale: 0,
    frontGuard: { arcDeg: 150, damageMul: 0.35 },
    attacks: {
      /** Quét kích hình cung rộng. */
      sweep: attack({
        windup: 1.0,
        strike: 0.2,
        recover: 0.9,
        range: 4.4,
        cooldown: 0.7,
        telegraph: { kind: "arc", radius: 5.0, angleDeg: 180 },
        shape: { kind: "arc", radius: 5.0, angleDeg: 180 },
        damage: 26,
        knockback: 9,
        hitstop: 0.1,
        weight: 2,
        track: 0.6,
      }),
      /** Hàng 6 cột nước chạy về phía mục tiêu. */
      tideLine: attack({
        windup: 0.9,
        strike: 0.4,
        recover: 0.9,
        range: 16,
        cooldown: 0.8,
        telegraph: { kind: "rect", length: 14, width: 3.4 },
        weight: 2,
        track: 0.7,
        hazard: {
          kind: "tide",
          radius: 1.7,
          delay: 0.5,
          damage: 20,
          knockback: 8,
          hitstop: 0.07,
          weight: 2,
          at: "target",
          count: 6,
          line: { step: 2.2, stepDelay: 0.12 },
        },
      }),
      /** Mưa đập đất quanh mục tiêu. */
      quakeRain: attack({
        windup: 0.8,
        strike: 0.3,
        recover: 0.9,
        range: 40,
        cooldown: 0.9,
        telegraph: { kind: "circle", radius: 2.4, forward: 0 },
        weight: 2,
        special: {
          type: "hazardRain",
          kind: "quake",
          radius: 2.6,
          damage: 22,
          knockback: 7,
          hitstop: 0.08,
          weight: 2,
          delays1: [0.9, 1.2, 1.5],
          delays2: [0.8, 1.0, 1.2, 1.4, 1.6],
          offsetMin: 2.5,
          offsetMax: 5,
        },
      }),
      /** Rung chuông: vòng 14 cầu nước, giai đoạn 2 hai vòng lệch nhau. */
      bellRing: attack({
        windup: 0.9,
        strike: 0.5,
        recover: 0.9,
        range: 12,
        cooldown: 0.8,
        telegraph: { kind: "circle", radius: 3.4, forward: 0 },
        weight: 1,
        special: { type: "ring", projectile: "tideOrb", count1: 14, count2: 14, spreadDeg: 360, volleys1: 1, volleys2: 2 },
      }),
      /** Xông thẳng. */
      charge: attack({
        windup: 1.1,
        strike: 0.55,
        recover: 1.3,
        range: 14,
        cooldown: 0.8,
        telegraph: { kind: "rect", length: 12, width: 3.6 },
        shape: { kind: "circle", radius: 2.2, forward: 1.2 },
        damage: 30,
        knockback: 12,
        hitstop: 0.1,
        weight: 2,
        track: 0.75,
        lungeSpeed: 20,
      }),
      /** Gọi xác chìm, giai đoạn 2 thêm lính lao. */
      summon: attack({
        windup: 1.0,
        strike: 0.3,
        recover: 0.8,
        range: 40,
        cooldown: 0.6,
        telegraph: { kind: "circle", radius: 4.4, forward: 0 },
        weight: 0,
        special: {
          type: "summon",
          archetype: "drowned",
          count: 4,
          extraArchetype2: "harpooner",
          extraCount2: 1,
          distMin: 3.5,
          distMax: 5,
          cap: 8,
          cooldown: 18,
        },
      }),
      /** Gầm chuyển giai đoạn. */
      roar: attack({
        windup: 0.6,
        strike: 0.4,
        recover: 0.6,
        range: 0,
        cooldown: 0.5,
        telegraph: { kind: "circle", radius: 6.5, forward: 0 },
        weight: 2,
      }),
    },
    boss: {
      spawnZRatio: 0.5,
      phase2HpRatio: 0.5,
      phase2: { speedMul: 1.2, cooldownMul: 0.75 },
      approachStop: 3.0,
      script1: ["auto", "tideLine", "auto", "quakeRain", "summon", "auto", "charge", "tideLine"],
      script2: ["auto", "bellRing", "tideLine", "charge", "auto", "quakeRain", "summon", "bellRing", "auto", "charge"],
      autoPick: ["sweep", "tideLine", "quakeRain"],
      roarAttack: "roar",
      roarBlast: { kind: "quake", radius: 6.5, damage: 18, knockback: 13, hitstop: 0.08, weight: 2, delay: 1.0 },
    },
  }),
} satisfies Record<string, EnemyStats>;

export type EnemyArchetype = keyof typeof ENEMIES;

export function getEnemyStats(archetype: string): EnemyStats {
  const stats = (ENEMIES as Record<string, EnemyStats>)[archetype];
  if (!stats) throw new Error(`Không có quái "${archetype}" trong src/data/enemies.ts`);
  return stats;
}

/** Đòn của quái theo khóa, undefined nếu không có. */
export function getEnemyAttack(archetype: string, attackId: string): EnemyAttack | undefined {
  return getEnemyStats(archetype).attacks[attackId];
}

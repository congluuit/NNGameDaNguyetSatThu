import type { HeroLook } from "../../data/gearLook";
import type { PlayerMods } from "../../data/rewards";
import type { PlayerId } from "./input";

/** Id thực thể, số nguyên tăng dần, không tái sử dụng trong một world. */
export type EntityId = number;

export type EntityKind = "player" | "enemy" | "projectile";

export type Team = "heroes" | "monsters";

/**
 * Trường chung của mọi thực thể. Tọa độ trên mặt phẳng XZ (Y hướng lên, sim không quan tâm Y).
 * Hướng nhìn lưu dạng vector đơn vị (fx, fz) thay vì góc, để sim không phải gọi hàm lượng giác
 * (kết quả sin, atan2 có thể lệch nhau giữa các trình duyệt). Render tự đổi sang góc.
 */
export interface EntityBase {
  readonly id: EntityId;
  readonly kind: EntityKind;
  team: Team;
  x: number;
  z: number;
  /** Vận tốc, đơn vị mỗi giây. */
  vx: number;
  vz: number;
  fx: number;
  fz: number;
  radius: number;
  /**
   * Trạng thái ở đầu bước gần nhất, chỉ để render nội suy. Không nằm trong snapshot,
   * khôi phục snapshot thì đặt bằng giá trị hiện tại.
   */
  prevX: number;
  prevZ: number;
  prevFx: number;
  prevFz: number;
}

export interface PlayerEntity extends EntityBase {
  readonly kind: "player";
  readonly playerId: PlayerId;
  heroId: string;
  /**
   * Đồ đang mặc, chỉ để trình bày (màu lưỡi, ánh sáng, áo, đai, bùa). Sim không đọc. Đặt lúc sinh, đi theo
   * snapshot tới máy khách co-op. Ở trại lửa game thay object mới mỗi khi người chơi đổi hoặc nâng đồ.
   */
  look: HeroLook;
  hp: number;
  maxHp: number;
  mass: number;
  moveSpeed: number;
  /** Nút đang giữ ở bước này và bước trước, để tính cạnh bấm. */
  buttons: number;
  prevButtons: number;
  /** Hướng ngắm gần nhất khác 0. */
  aimX: number;
  aimZ: number;

  // ---- Phase 1: trạng thái chiến đấu (render, ui chỉ đọc) ----
  /** Hành động đang chạy. "none" là tự do (đứng hoặc chạy, phân biệt bằng vận tốc). */
  action: PlayerAction;
  /** Khóa trong MOVES (src/data/moves.ts) của hành động đang chạy, "" khi action = "none". */
  moveId: string;
  /** Số tick đã trôi trong hành động. Không tăng khi đang dừng hình (hitstopTicks > 0). */
  actionTick: number;
  /** Tăng 1 mỗi lần bắt đầu một hành động mới. Render dựa vào đây để phát lại clip. */
  actionSeq: number;
  /** Số lần lướt còn lại và số tick tới khi hồi thêm 1 lần (0 khi đã đầy). */
  dashCharges: number;
  dashRechargeTicks: number;
  /** Tick hồi chiêu còn lại của skill1, skill2, skill3. */
  cooldowns: [number, number, number];
  /** Thanh Huyết Nguyệt, 0 đến GAUGE_MAX. */
  gauge: number;
  /** Tick còn lại của trạng thái Huyết Nguyệt Thực, 0 là không bật. */
  eclipseTicks: number;
  /** Số đòn trúng liên tiếp và tick còn lại trước khi rớt combo. */
  combo: number;
  comboTicks: number;
  /** Tick bất tử còn lại (lướt, vừa trúng đòn). */
  invulnTicks: number;
  /** Tick dừng hình còn lại. Trong lúc này hành động và di chuyển của thực thể đứng yên. */
  hitstopTicks: number;

  // ---- Phase 1: trạng thái nội bộ của sim ----
  /**
   * Hệ số tốc độ của hành động đang chạy, 1 là bình thường. Huyết Nguyệt làm đòn đánh thường nhanh hơn
   * (thời gian đòn chia cho số này). Render nhân vào clipSpeed khi phát clip.
   */
  actionSpeed: number;
  /** Đòn kế trong chuỗi đánh thường và tick còn lại trước khi chuỗi quay về atk1. */
  chainNext: string;
  chainTicks: number;
  /** Nút đang nằm trong bộ đệm input (cờ Button, 0 là trống) và tick còn hiệu lực. */
  bufferButton: number;
  bufferTicks: number;
  /** Quãng lao tới của hành động hiện tại, mét (đã rút ngắn nếu quái đứng sát). */
  lungeDist: number;
  /** Cửa sổ trúng đang mở (-1 là chưa mở), đã nhận dừng hình trong cửa sổ này chưa, các id đã trúng. */
  hitWindow: number;
  hitWindowStopped: boolean;
  hitIds: EntityId[];
  /** Đã phóng đạn của hành động này chưa. */
  projFired: boolean;
  /** Truy Ảnh: số mục tiêu còn được nối và các id đã chém trong lần dùng này. */
  pursuitLeft: number;
  pursuitVisited: EntityId[];
  /** Vận tốc đẩy lùi (tắt dần), cộng vào vận tốc di chuyển. */
  kbX: number;
  kbZ: number;

  // ---- Phase 2: phần thưởng trong lượt chơi ----
  /**
   * Hệ số từ các phần thưởng đã nhặt (src/data/rewards.ts). Không sửa tại chỗ: mỗi lần nhặt thì
   * gán một object mới từ computeMods. Render, ui chỉ đọc (ví dụ mods.orbs để vẽ vòng nguyên tố).
   */
  mods: PlayerMods;
  /** Góc quay của vòng nguyên tố, radian, tăng dần mỗi tick. */
  orbAngle: number;
  /**
   * Co-op: tiến độ hồi sinh khi đã gục, tính bằng tick (đầy ở secondsToTicks(COOP.reviveSec)).
   * Đồng đội đứng cạnh thì tăng, không ai cạnh thì tụt. Ngoài lúc gục luôn là 0.
   */
  reviveTicks: number;

  // ---- Hồi máu tự nhiên (src/data/recovery.ts, src/sim/run/recovery.ts) ----
  /**
   * Huyết Ảnh: lượng máu lấy lại được bằng cách đánh trúng quái. hp + rallyHp không vượt maxHp.
   * Ui vẽ thành vệt ảnh nối sau phần máu còn lại.
   */
  rallyHp: number;
  /** Tick còn lại trước khi vệt Huyết Ảnh bắt đầu tụt. */
  rallyHoldTicks: number;
  /** Tick còn lại trước khi hồi dần chạy lại (đặt lại mỗi lần mất máu). */
  regenDelayTicks: number;
  /** Phần máu lẻ đã hồi dần mà chưa cộng (máu luôn là số nguyên). */
  regenAcc: number;
  /** Nghỉ chân: lượng máu còn được hồi trong phòng đã sạch này. Đặt lúc dọn phòng. */
  calmLeft: number;
}

export type PlayerAction = "none" | "attack" | "dash" | "skill" | "hurt" | "dead";

/**
 * Trạng thái quái. Mọi đòn đi qua ba pha windup (có vạch báo), strike, recover.
 * Quái chết thì sim phát death rồi despawn ngay (reason "killed"), render tự giữ xác để diễn.
 */
export type EnemyState = "spawn" | "idle" | "chase" | "windup" | "strike" | "recover" | "stagger";

export interface EnemyEntity extends EntityBase {
  readonly kind: "enemy";
  /** Khóa trong src/data/enemies.ts. */
  archetype: string;
  hp: number;
  maxHp: number;
  mass: number;
  moveSpeed: number;

  // ---- Phase 1 ----
  state: EnemyState;
  /** Tick đã trôi trong trạng thái hiện tại (không tăng khi dừng hình). */
  stateTick: number;
  /** Tăng 1 mỗi lần đổi trạng thái. */
  stateSeq: number;
  /** Khóa đòn đang ra (trong EnemyStats.attacks), "" khi không ra đòn. */
  attackId: string;
  /** Tick còn bị đánh dấu, 0 là không. */
  markTicks: number;
  /** Giáp cứng còn lại và tối đa (0 nếu loại quái không có giáp). Còn giáp thì không bị choáng, đẩy lùi. */
  armor: number;
  maxArmor: number;
  hitstopTicks: number;

  // ---- Phase 1: trạng thái nội bộ của sim ----
  /** Đợt quái đã sinh ra con này (0 trở đi), -1 là sinh tay (công cụ thử), không tính vào đợt. */
  wave: number;
  /** Người chơi đang nhắm (0 là chưa có). */
  targetId: EntityId;
  /** Độ dài trạng thái hiện tại tính bằng tick, dùng cho stagger. */
  stateDuration: number;
  /** Tick nghỉ còn lại trước khi được ra đòn tiếp. */
  attackCd: number;
  /** Đang giữ attack token và số tick đã giữ. */
  hasToken: boolean;
  tokenTicks: number;
  /** Tick còn lại tới khi giáp hồi đầy (chỉ chạy khi giáp đã vỡ). */
  armorRegenTicks: number;
  /** Chiều đi vòng quanh người chơi khi chờ token, 1 hoặc -1. */
  orbitSign: number;
  /** Các id đã trúng trong pha strike hiện tại. */
  hitIds: EntityId[];
  /** Vận tốc đẩy lùi (tắt dần), cộng vào vận tốc di chuyển. */
  kbX: number;
  kbZ: number;

  // ---- Phase 2 ----
  /** Tick còn bị làm chậm và tỉ lệ chậm (0.3 là chậm 30%). */
  slowTicks: number;
  slowAmount: number;
  /** Tick còn trúng độc, máu rút mỗi giây, người gây ra (để tính công giết) và phần lẻ sát thương cộng dồn. */
  poisonTicks: number;
  poisonDps: number;
  poisonSourceId: EntityId;
  poisonAcc: number;
  /** Tick còn lại tới khi một quả cầu nguyên tố được chạm lại con này. */
  orbCdTicks: number;
  /** Giai đoạn của boss (1 trở đi), 0 với quái thường. */
  bossPhase: number;
  /** Bộ đếm riêng của AI boss (chuỗi đòn, lượt gọi quái...). */
  aiCounter: number;

  // ---- Phase 4 (không bắt buộc để các bản dựng tay ngoài sim không phải khai; world.spawnEnemy luôn đặt) ----
  /** Điểm mục tiêu đã chốt cho đòn đang ra (nhảy vồ, bẫy đặt tại mục tiêu) và đã chốt chưa. */
  lockX?: number;
  lockZ?: number;
  lockOn?: boolean;
  /** Số lần còn phải ra lại đòn hiện tại (chuỗi lặp, EnemyAttack.repeat). */
  chainLeft?: number;
}

export interface ProjectileEntity extends EntityBase {
  readonly kind: "projectile";
  ownerId: EntityId;
  /** Số tick còn sống. Về 0 thì tự biến mất. */
  ttl: number;
  /** Loại đạn, khóa trong PROJECTILES (src/data/moves.ts). Ví dụ "crescent", "bolt". */
  projType: string;
  /** Các id đã trúng (mỗi mục tiêu chỉ trúng một lần). */
  hitIds: EntityId[];
}

export type Entity = PlayerEntity | EnemyEntity | ProjectileEntity;

/** Thực thể có thân, tham gia đẩy nhau khi chồng lấn. */
export type BodyEntity = PlayerEntity | EnemyEntity;

export function isBody(e: Entity): e is BodyEntity {
  return e.kind !== "projectile";
}

/** Các trường chỉ phục vụ nội suy, bị loại khỏi snapshot. */
export type InterpKeys = "prevX" | "prevZ" | "prevFx" | "prevFz";

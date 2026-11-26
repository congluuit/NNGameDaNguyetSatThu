import type { RoomKind } from "../../data/stages";
import type { RewardChoice, RunStats } from "../run/runState";
import type { EntityId, EntityKind, Team } from "./entity";

/*
 * Sự kiện đầu ra của sim. Render, vfx, audio, ui chỉ phản ứng với các sự kiện này,
 * không tự suy ra từ trạng thái. Mọi sự kiện là object thuần để gửi được qua mạng.
 *
 * Thêm loại sự kiện mới:
 *   1. Khai báo interface có trường `type` là chuỗi hằng mới và trường `tick`.
 *   2. Thêm vào union SimEvent bên dưới.
 * Bên nghe dùng bus.on("tênLoại", ...) và nhận đúng kiểu nhờ SimEventOf.
 */

export type DespawnReason = "removed" | "expired" | "outOfBounds" | "killed";

/** Ô chiêu, khớp với các nút trong InputCommand. */
export type SkillSlot = "attack" | "dash" | "skill1" | "skill2" | "skill3" | "ultimate";

export interface SpawnEvent {
  type: "spawn";
  tick: number;
  id: EntityId;
  kind: EntityKind;
  x: number;
  z: number;
}

export interface DespawnEvent {
  type: "despawn";
  tick: number;
  id: EntityId;
  reason: DespawnReason;
}

export interface HitEvent {
  type: "hit";
  tick: number;
  sourceId: EntityId;
  targetId: EntityId;
  damage: number;
  crit: boolean;
  /** Điểm trúng trên XZ, để đặt vệt máu, số sát thương. */
  x: number;
  z: number;
  /** Hướng đẩy lùi (đơn vị), (0, 0) nếu không đẩy. */
  dirX: number;
  dirZ: number;
  /** Khóa đòn gây ra (MOVES, đòn quái hoặc loại đạn). */
  moveId: string;
  /** Độ nặng của đòn: 0 nhẹ, 1 vừa, 2 nặng. Quyết định rung, âm thanh, tia trúng. */
  weight: 0 | 1 | 2;
  backstab: boolean;
  /** Mục tiêu đang bị đánh dấu lúc trúng. */
  marked: boolean;
  /** Đòn bị giáp cứng đỡ (trừ vào giáp, máu chỉ mất một phần). */
  armored: boolean;
  /** Đòn này giết mục tiêu. */
  killed: boolean;
}

/** Hình dạng vùng trúng, tính từ vị trí và hướng nhìn của người ra đòn. Góc tính bằng độ. */
export type HitShape =
  | { kind: "arc"; radius: number; angleDeg: number }
  | { kind: "circle"; radius: number; forward: number }
  | { kind: "rect"; length: number; width: number };

/** Người chơi bắt đầu một hành động (đòn đánh, lướt, skill, chiêu cuối). */
export interface ActionStartEvent {
  type: "actionStart";
  tick: number;
  id: EntityId;
  slot: SkillSlot;
  moveId: string;
  dirX: number;
  dirZ: number;
}

/** Cửa sổ gây sát thương mở ra (người chơi hoặc quái). Dùng để vẽ vệt chém, phát tiếng vung. */
export interface SwingEvent {
  type: "swing";
  tick: number;
  id: EntityId;
  moveId: string;
  /** Thứ tự nhát trong đòn (0 là nhát đầu). */
  hitIndex: number;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  shape: HitShape;
  /** Số tick cửa sổ mở. */
  ticks: number;
}

/** Vạch cảnh báo trên mặt đất trước đòn của quái. attached = true thì đi theo quái trong lúc gồng. */
export interface TelegraphEvent {
  type: "telegraph";
  tick: number;
  id: EntityId;
  attackId: string;
  shape: HitShape;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  ticks: number;
  attached: boolean;
}

/** Dịch chuyển tức thời (Truy Ảnh). */
export interface BlinkEvent {
  type: "blink";
  tick: number;
  id: EntityId;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

export interface MarkEvent {
  type: "mark";
  tick: number;
  targetId: EntityId;
  sourceId: EntityId;
}

export interface ArmorBreakEvent {
  type: "armorBreak";
  tick: number;
  id: EntityId;
}

/** Combo đổi. tier là mốc combo (0 là chưa tới mốc nào). dropped = true khi combo rớt về 0. */
export interface ComboEvent {
  type: "combo";
  tick: number;
  id: EntityId;
  count: number;
  tier: number;
  tierUp: boolean;
  dropped: boolean;
}

/** Bật, tắt Huyết Nguyệt Thực. */
export interface EclipseEvent {
  type: "eclipse";
  tick: number;
  id: EntityId;
  active: boolean;
}

/** Bắt đầu một đợt quái. */
export interface WaveEvent {
  type: "wave";
  tick: number;
  index: number;
  total: number;
  count: number;
}

/** Dọn xong mọi đợt. */
export interface ArenaClearEvent {
  type: "arenaClear";
  tick: number;
}

export interface DeathEvent {
  type: "death";
  tick: number;
  id: EntityId;
  killerId: EntityId | null;
}

export interface SkillStartEvent {
  type: "skillStart";
  tick: number;
  casterId: EntityId;
  slot: SkillSlot;
  /** Khóa chiêu trong src/data. */
  skillId: string;
  dirX: number;
  dirZ: number;
}

// ---------------------------------------------------------------- Phase 2: lượt chơi

/** Bắt đầu lượt chơi. traits là các khóa trong TRAITS (src/data/stages.ts). */
export interface RunStartEvent {
  type: "runStart";
  tick: number;
  stageId: string;
  roomTotal: number;
  traits: string[];
}

/**
 * Vào một phòng mới (kể cả phòng đầu). Sân đổi cỡ thành halfSize, người chơi đã được đưa về mép -Z.
 * Render dựng lại sân, ui hiện "Phòng n / tổng". variant là số nguyên ngẫu nhiên để chọn kiểu trang trí.
 */
export interface RoomEnterEvent {
  type: "roomEnter";
  tick: number;
  index: number;
  total: number;
  kind: RoomKind;
  halfSize: number;
  variant: number;
}

/** Phòng đã sạch quái. */
export interface RoomClearEvent {
  type: "roomClear";
  tick: number;
  index: number;
  kind: RoomKind;
}

/** Chào ba phần thưởng cho một người chơi. rare = true (phòng tinh anh): mỗi lựa chọn lên 2 cấp. */
export interface RewardOfferEvent {
  type: "rewardOffer";
  tick: number;
  playerId: number;
  choices: RewardChoice[];
  rare: boolean;
}

/** Người chơi đã nhặt một phần thưởng, level là cấp sau khi nhặt. */
export interface RewardPickedEvent {
  type: "rewardPicked";
  tick: number;
  playerId: number;
  entityId: EntityId;
  rewardId: string;
  level: number;
}

/** Cửa sang phòng kế mở ra tại (x, z). */
export interface DoorOpenEvent {
  type: "doorOpen";
  tick: number;
  x: number;
  z: number;
}

/** Bẫy trên mặt đất: "warn" lúc đặt (vẽ vòng báo trong ticks tick), "strike" lúc nổ. */
export interface HazardEvent {
  type: "hazard";
  tick: number;
  hazardId: number;
  phase: "warn" | "strike";
  /** Khóa hình ảnh: "root", "slam", "thorn", "afterimage"... */
  kind: string;
  x: number;
  z: number;
  radius: number;
  /** Số tick từ lúc báo tới lúc nổ (0 ở phase "strike"). */
  ticks: number;
  hits: Team;
}

/** Quái dính trạng thái xấu. */
export interface StatusEvent {
  type: "status";
  tick: number;
  targetId: EntityId;
  kind: "slow" | "poison";
  ticks: number;
}

/**
 * Nguồn hồi máu. "regen" (hồi dần, nghỉ chân) và "rally" (Huyết Ảnh) phát dày, từng lượng nhỏ,
 * nên vfx và âm thanh làm nhẹ hơn các nguồn còn lại.
 */
export type HealSource = "kill" | "room" | "reward" | "regen" | "rally";

/** Người chơi được hồi máu (giết quái, dọn phòng, phần thưởng, hồi dần, Huyết Ảnh). */
export interface HealEvent {
  type: "heal";
  tick: number;
  id: EntityId;
  amount: number;
  source: HealSource;
}

/** Tia sét nhảy từ điểm này sang điểm kia (vòng sét). */
export interface ChainEvent {
  type: "chain";
  tick: number;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

/** Boss chuyển giai đoạn (phase 2 trở đi). */
export interface BossPhaseEvent {
  type: "bossPhase";
  tick: number;
  id: EntityId;
  phase: number;
}

/** Lượt chơi kết thúc: thắng (hạ boss) hoặc thua (mọi người chơi gục). */
export interface RunEndEvent {
  type: "runEnd";
  tick: number;
  victory: boolean;
  stars: boolean[];
  stats: RunStats;
}

/** Co-op: người chơi đã gục đứng dậy (đồng đội hồi sinh, hoặc tự đứng dậy khi dọn xong phòng). */
export interface ReviveEvent {
  type: "revive";
  tick: number;
  /** Thực thể người chơi được hồi sinh. */
  id: EntityId;
  playerId: number;
  /** Thực thể đồng đội đã hồi sinh (người đứng gần nhất lúc xong), 0 nếu tự đứng dậy khi dọn phòng. */
  byId: EntityId;
  hp: number;
}

export type SimEvent =
  | RunStartEvent
  | ReviveEvent
  | RoomEnterEvent
  | RoomClearEvent
  | RewardOfferEvent
  | RewardPickedEvent
  | DoorOpenEvent
  | HazardEvent
  | StatusEvent
  | HealEvent
  | ChainEvent
  | BossPhaseEvent
  | RunEndEvent
  | SpawnEvent
  | DespawnEvent
  | HitEvent
  | DeathEvent
  | SkillStartEvent
  | ActionStartEvent
  | SwingEvent
  | TelegraphEvent
  | BlinkEvent
  | MarkEvent
  | ArmorBreakEvent
  | ComboEvent
  | EclipseEvent
  | WaveEvent
  | ArenaClearEvent;

export type SimEventType = SimEvent["type"];

export type SimEventOf<T extends SimEventType> = Extract<SimEvent, { type: T }>;

export type SimEventListener<T extends SimEventType> = (event: SimEventOf<T>) => void;

/**
 * Bus phát sự kiện theo loại. Thuần TypeScript, dùng được cả ở máy chủ phòng không có hình.
 * Thứ tự gọi: theo thứ tự sự kiện, trong cùng sự kiện theo thứ tự đăng ký.
 */
export class SimEventBus {
  private readonly byType = new Map<SimEventType, Array<(e: SimEvent) => void>>();
  private readonly any: Array<(e: SimEvent) => void> = [];

  /** Đăng ký nghe một loại sự kiện. Trả về hàm hủy đăng ký. */
  on<T extends SimEventType>(type: T, listener: SimEventListener<T>): () => void {
    let list = this.byType.get(type);
    if (!list) {
      list = [];
      this.byType.set(type, list);
    }
    const fn = listener as (e: SimEvent) => void;
    list.push(fn);
    return () => removeItem(list, fn);
  }

  /** Nghe mọi sự kiện (ghi log, gửi mạng). */
  onAny(listener: (e: SimEvent) => void): () => void {
    this.any.push(listener);
    return () => removeItem(this.any, listener);
  }

  dispatch(events: readonly SimEvent[]): void {
    for (const e of events) {
      const list = this.byType.get(e.type);
      if (list) for (const fn of list.slice()) fn(e);
      for (const fn of this.any.slice()) fn(e);
    }
  }

  clear(): void {
    this.byType.clear();
    this.any.length = 0;
  }
}

function removeItem<T>(list: T[], item: T): void {
  const i = list.indexOf(item);
  if (i >= 0) list.splice(i, 1);
}

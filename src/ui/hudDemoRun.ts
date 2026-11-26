/**
 * Lượt chơi giả cho trang thử HUD (sandbox/hud-demo.html): mô phỏng thô RunDirector để phát đủ sự kiện
 * runStart, roomEnter, wave, roomClear, rewardOffer, rewardPicked, doorOpen, bossPhase, runEnd
 * và giữ một RunState để ui đọc. Không dùng sim thật.
 */
import { REWARDS, computeMods } from "../data/rewards";
import { STAGE_1_1, ROOM_TUNING } from "../data/stages";
import type { StageConfig } from "../data/stages";
import { SIM_HZ } from "../sim/core/constants";
import type { EnemyEntity, PlayerEntity } from "../sim/core/entity";
import type { SimEvent } from "../sim/core/events";
import { createRunState } from "../sim/run/runState";
import type { RewardChoice, RunPlayerState, RunState } from "../sim/run/runState";

export interface DemoHost {
  emit(e: SimEvent): void;
  tick(): number;
  readonly player: PlayerEntity;
  clearEnemies(): void;
  spawnEnemy(archetype: string, x: number, z: number): EnemyEntity;
  /** Sinh một đợt quái thường và phát sự kiện wave. */
  startWave(index: number, total: number): void;
  setHalfSize(h: number): void;
}

const LOCAL = 0;

export class DemoRun {
  state: RunState = createRunState();
  /** Stage đang chơi (trang thử đổi được khi bấm Xuất chinh ở trại). */
  stage: StageConfig = STAGE_1_1;
  /** Lựa chọn chờ áp dụng ở bước kế (1 đến 3), giống InputCommand.choice. */
  pendingChoice = 0;
  private wave = 0;
  private waveTotal = 0;

  private readonly host: DemoHost;

  constructor(host: DemoHost) {
    this.host = host;
  }

  private get me(): RunPlayerState {
    let ps = this.state.players[LOCAL];
    if (!ps) {
      ps = { rewards: {}, order: [], offer: null };
      this.state.players[LOCAL] = ps;
    }
    return ps;
  }

  start(): void {
    this.state = createRunState();
    this.state.stageId = this.stage.id;
    this.state.roomTotal = this.stage.rooms.length;
    this.state.phase = "fighting";
    this.me;
    this.applyMods();
    this.host.emit({ type: "runStart", tick: this.host.tick(), stageId: this.stage.id, roomTotal: this.state.roomTotal, traits: [...this.stage.traits] });
    this.enterRoom(0);
  }

  enterRoom(i: number): void {
    const spec = this.stage.rooms[i];
    if (!spec) return;
    const s = this.state;
    s.roomIndex = i;
    s.roomKind = spec.kind;
    s.phase = "fighting";
    s.phaseTicks = 0;
    s.bossId = 0;
    this.host.clearEnemies();
    this.host.setHalfSize(spec.halfSize);
    const p = this.host.player;
    p.x = 0;
    p.z = -spec.halfSize + ROOM_TUNING.entryInset;
    this.host.emit({ type: "roomEnter", tick: this.host.tick(), index: i, total: s.roomTotal, kind: spec.kind, halfSize: spec.halfSize, variant: i * 7 });
    this.waveTotal = spec.waves;
    this.startWave(0);
  }

  private startWave(i: number): void {
    this.wave = i;
    if (this.state.roomKind === "boss") {
      const b = this.host.spawnEnemy("boss", 0, this.host.player.z + 7);
      this.state.bossId = b.id;
      this.host.emit({ type: "wave", tick: this.host.tick(), index: i, total: this.waveTotal, count: 1 });
      return;
    }
    this.host.startWave(i, this.waveTotal);
    if (this.state.roomKind === "elite" && i === this.waveTotal - 1) this.host.spawnEnemy("elite", 2, this.host.player.z + 5);
  }

  /** Gọi khi sân hết quái. */
  onRoomEmpty(): void {
    if (this.state.phase !== "fighting") return;
    if (this.wave + 1 < this.waveTotal) this.startWave(this.wave + 1);
    else this.clearRoom();
  }

  private clearRoom(): void {
    const s = this.state;
    s.stats.roomsCleared++;
    this.host.emit({ type: "roomClear", tick: this.host.tick(), index: s.roomIndex, kind: s.roomKind });
    if (s.roomKind === "boss") {
      this.endRun(true);
      return;
    }
    s.phase = "reward";
    s.phaseTicks = 0;
    this.offer(s.roomKind === "elite");
  }

  /** Chào 3 phần thưởng ngẫu nhiên chưa đầy cấp. */
  offer(rare: boolean): void {
    const me = this.me;
    const pool = Object.values(REWARDS).filter((r) => !r.instant && (me.rewards[r.id] ?? 0) < r.maxLevel);
    const choices: RewardChoice[] = [];
    while (choices.length < 3 && pool.length > 0) {
      const r = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]!;
      choices.push({ rewardId: r.id, level: Math.min(r.maxLevel, (me.rewards[r.id] ?? 0) + (rare ? 2 : 1)) });
    }
    if (choices.length < 3) choices.push({ rewardId: "mend", level: 1 });
    this.state.phase = "reward";
    me.offer = choices;
    this.host.emit({ type: "rewardOffer", tick: this.host.tick(), playerId: LOCAL, choices: choices.map((c) => ({ ...c })), rare });
  }

  private pick(index: number): void {
    const me = this.me;
    const c = me.offer?.[index];
    if (!c) return;
    me.offer = null;
    const def = REWARDS[c.rewardId];
    if (def?.instant) {
      const p = this.host.player;
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.3);
    } else {
      if (!(c.rewardId in me.rewards)) me.order.push(c.rewardId);
      me.rewards[c.rewardId] = c.level;
      this.applyMods();
    }
    this.host.emit({ type: "rewardPicked", tick: this.host.tick(), playerId: LOCAL, entityId: this.host.player.id, rewardId: c.rewardId, level: c.level });
    this.openDoor();
  }

  private openDoor(): void {
    const s = this.state;
    const half = this.stage.rooms[s.roomIndex]?.halfSize ?? 15;
    s.phase = "door";
    s.phaseTicks = 0;
    s.doorX = 0;
    s.doorZ = half - ROOM_TUNING.doorInset;
    this.host.emit({ type: "doorOpen", tick: this.host.tick(), x: s.doorX, z: s.doorZ });
  }

  private applyMods(): void {
    const p = this.host.player;
    p.mods = computeMods(this.me.rewards);
    p.maxHp = 100 + p.mods.maxHpAdd;
  }

  endRun(victory: boolean): void {
    const s = this.state;
    if (s.phase === "victory" || s.phase === "defeat") return;
    s.phase = victory ? "victory" : "defeat";
    const st = s.stats;
    const stars = victory ? [true, st.ticks <= 600 * SIM_HZ, st.damageTaken <= 220] : [false, false, false];
    s.result = { victory, stars };
    s.bossId = victory ? 0 : s.bossId;
    this.host.emit({ type: "runEnd", tick: this.host.tick(), victory, stars, stats: { ...st } });
  }

  /** Gọi mỗi bước giả lập. walkToDoor: tự đi vào cửa (chế độ tự đánh). */
  step(walkToDoor: boolean): void {
    const s = this.state;
    if (s.phase === "idle") return;
    s.phaseTicks++;
    if (s.phase === "fighting") s.stats.ticks++;
    if (s.phase === "reward" && this.pendingChoice > 0) {
      this.pick(this.pendingChoice - 1);
      this.pendingChoice = 0;
    }
    const p = this.host.player;
    if (s.phase === "door") {
      const dx = s.doorX - p.x;
      const dz = s.doorZ - p.z;
      const d = Math.hypot(dx, dz);
      if (walkToDoor && d > 0.01) {
        const v = Math.min(d, (p.moveSpeed * 1.4) / SIM_HZ);
        p.x += (dx / d) * v;
        p.z += (dz / d) * v;
      }
      if (d < ROOM_TUNING.doorRadius && s.phaseTicks > 30) this.enterRoom(s.roomIndex + 1);
    }
    if (s.bossId) {
      const b = this.bossEntity();
      if (b && b.bossPhase < 2 && b.hp <= b.maxHp * 0.5) {
        b.bossPhase = 2;
        this.host.emit({ type: "bossPhase", tick: this.host.tick(), id: b.id, phase: 2 });
      }
    }
    if (p.action === "dead" && s.phase !== "defeat" && s.phase !== "victory") this.endRun(false);
  }

  private bossEntity(): EnemyEntity | undefined {
    return this.bossLookup?.(this.state.bossId);
  }

  /** Tra thực thể boss (hudDemo gán). */
  bossLookup: ((id: number) => EnemyEntity | undefined) | null = null;

  onKill(): void {
    this.state.stats.kills++;
  }
  onDamageDealt(n: number): void {
    this.state.stats.damageDealt += n;
  }
  onDamageTaken(n: number): void {
    this.state.stats.damageTaken += n;
  }
  onCombo(n: number): void {
    if (n > this.state.stats.maxCombo) this.state.stats.maxCombo = n;
  }

  // ---- công cụ thử (khớp chữ ký world.run)
  skipRoom(): void {
    if (this.state.phase !== "fighting") return;
    this.host.clearEnemies();
    this.wave = this.waveTotal;
    this.clearRoom();
  }

  grantReward(_playerId: number, rewardId: string): void {
    const def = REWARDS[rewardId];
    if (!def) return;
    const me = this.me;
    const lv = Math.min(def.maxLevel, (me.rewards[rewardId] ?? 0) + 1);
    if (!(rewardId in me.rewards)) me.order.push(rewardId);
    me.rewards[rewardId] = lv;
    this.applyMods();
    this.host.emit({ type: "rewardPicked", tick: this.host.tick(), playerId: LOCAL, entityId: this.host.player.id, rewardId, level: lv });
  }

  jumpToRoom(index: number): void {
    this.enterRoom(Math.max(0, Math.min(this.stage.rooms.length - 1, index)));
  }
}

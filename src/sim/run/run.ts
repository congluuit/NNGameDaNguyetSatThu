import { getReward, REWARD_TUNING } from "../../data/rewards";
import { getTrait, ROOM_TUNING, STAGES } from "../../data/stages";
import type { RoomSpec, StageConfig, StarCondition, TraitDef } from "../../data/stages";
import { SIM_HZ, secondsToTicks } from "../core/constants";
import type { EntityKind, PlayerEntity, Team } from "../core/entity";
import { Rng } from "../core/rng";
import type { PlayerSlot } from "../core/scenario";
import type { CommandFrame, World } from "../core/world";
import { bossSpawnPoint, isBossArchetype } from "../enemy/boss";
import { addHazard, clearHazards } from "./hazards";
import { applyReward, healPlayer, refreshPlayerMods, rollRewardChoices } from "./rewardOffer";
import { beginCalm } from "./recovery";
import { generateRoomWaves, roomArena, roomSeed } from "./roomGen";
import { coopEnemyScale, reviveAllDowned, updateRevives } from "./revive";
import { createRunState } from "./runState";
import type { RunPlayerState, RunState } from "./runState";

const spawnAt = { x: 0, z: 0 };

/** Khoảng cách ngang giữa các người chơi khi xếp hàng ở mép phòng, mét. */
const LINE_SPACING = 1.5;

/** Thông số bẫy trait cố định (không nằm trong TraitDef). */
const TRAIT_HAZARD_HITSTOP = 0.06;

/**
 * Điều phối lượt chơi: chuỗi phòng, phần thưởng, cửa, chấm sao. Nằm trên Director (Director chỉ lo
 * đợt quái trong một phòng). World gọi update() cuối mỗi bước, sau director.
 *
 * Mọi thứ cần để chạy tiếp nằm trong state (object thuần, có trong snapshot). Danh sách đợt quái của phòng
 * không lưu mà sinh lại từ roomVariant (xem roomGen.ts), nên setState dựng lại được cấu hình director.
 */
export class RunDirector {
  /** Trạng thái thuần, có trong snapshot. Tầng hiển thị chỉ đọc. */
  state: RunState = createRunState();
  protected readonly world: World;
  protected stage: StageConfig | null = null;
  /** Suy ra từ stage và state.players, dựng lại trong start và setState. */
  private hazardTraits: TraitDef[] = [];
  private playerIds: number[] = [];

  constructor(world: World) {
    this.world = world;
  }

  /** Stage đang chơi (null khi phase = "idle"). */
  get stageConfig(): StageConfig | null {
    return this.stage;
  }

  /** Phòng hiện tại (null khi không có lượt chơi). */
  get room(): RoomSpec | null {
    return this.stage?.rooms[this.state.roomIndex] ?? null;
  }

  /**
   * Bắt đầu lượt chơi mới trên world đang trống: sinh người chơi, phát runStart, vào phòng 0
   * (phát roomEnter, đặt cỡ sân, dựng đợt quái cho director).
   */
  start(stage: StageConfig, players: ReadonlyArray<PlayerSlot>): void {
    if (stage.rooms.length === 0) throw new Error(`Stage ${stage.id} không có phòng nào`);
    const s = createRunState();
    s.stageId = stage.id;
    s.roomTotal = stage.rooms.length;
    this.state = s;
    players.forEach((slot, i) => {
      const p = this.world.spawnPlayer(slot.playerId, slot.heroId, (i - (players.length - 1) / 2) * LINE_SPACING, 0);
      if (slot.look) p.look = { ...slot.look };
      const rp: RunPlayerState = { rewards: {}, order: [], offer: null };
      if (slot.bonus) rp.bonus = slot.bonus;
      s.players[slot.playerId] = rp;
      // Thưởng ngoài trận có hiệu lực ngay từ phòng đầu, máu đầy theo máu tối đa mới.
      if (rp.bonus) {
        refreshPlayerMods(p, rp);
        p.hp = p.maxHp;
      }
    });
    this.bindStage(stage);
    this.world.emit({
      type: "runStart",
      tick: this.world.tick,
      stageId: stage.id,
      roomTotal: s.roomTotal,
      traits: stage.traits.slice(),
    });
    this.enterRoom(0);
  }

  /** Gọi cuối mỗi bước sim. commands để đọc lựa chọn phần thưởng (InputCommand.choice). */
  update(commands: CommandFrame): void {
    const s = this.state;
    if (!this.stage) return;
    if (s.phase !== "fighting" && s.phase !== "reward" && s.phase !== "door") return;
    if (this.allPlayersDown()) {
      this.finish(false);
      return;
    }
    s.phaseTicks++;
    if (this.playerIds.length > 1) updateRevives(this.world, this.playerIds);
    if (s.phase === "fighting") this.updateFighting();
    else if (s.phase === "reward") this.updateReward(commands);
    else this.updateDoor();
  }

  /** Thoát lượt chơi: về pha "idle", director đứng yên. Không hủy thực thể (bên gọi tự dọn world). */
  reset(): void {
    this.state = createRunState();
    this.bindStage(null);
    this.world.director.stop();
  }

  /** Công cụ thử: dọn phòng hiện tại ngay (xóa quái, coi như đã sạch). */
  skipRoom(): void {
    if (this.state.phase !== "fighting") return;
    this.removeAll("enemy");
    const d = this.world.director.getState();
    this.world.director.setState({ ...d, phase: "clear" });
  }

  /** Công cụ thử: tặng một phần thưởng (lên 1 cấp) cho người chơi. Dùng được cả ở sân thử. */
  grantReward(playerId: number, rewardId: string): void {
    const p = this.world.getPlayerEntity(playerId);
    const def = getReward(rewardId);
    if (!p || !def) return;
    let rp = this.state.players[playerId];
    if (!rp) {
      rp = { rewards: {}, order: [], offer: null };
      this.state.players[playerId] = rp;
      this.playerIds = sortedIds(this.state);
    }
    const cur = rp.rewards[def.id] ?? 0;
    if (!def.instant && cur >= def.maxLevel) return;
    applyReward(this.world, p, rp, def.id, def.instant ? 1 : cur + 1);
  }

  /**
   * Co-op: một người chơi rời lượt (mất kết nối). Hủy thực thể (despawn reason "removed"), bỏ khỏi state.players.
   * Hệ số quái của phòng hiện tại giữ nguyên, phòng sau tính theo số người còn lại.
   */
  removePlayer(playerId: number): void {
    const p = this.world.getPlayerEntity(playerId);
    if (p) this.world.despawn(p.id, "removed");
    if (this.state.players[playerId]) {
      delete this.state.players[playerId];
      this.playerIds = sortedIds(this.state);
    }
  }

  getState(): RunState {
    return this.state;
  }

  /** Nạp trạng thái từ snapshot (kèm stage tra theo state.stageId). */
  setState(state: RunState): void {
    this.state = state;
    const stage = STAGES[state.stageId] ?? null;
    this.bindStage(stage);
    if (!stage || state.phase === "idle") return;
    const room = stage.rooms[state.roomIndex];
    if (room) this.world.director.setArena(this.arenaFor(room, state.roomVariant, state.roomIndex));
  }

  // ---------------------------------------------------------------- phòng

  private bindStage(stage: StageConfig | null): void {
    this.stage = stage;
    this.hazardTraits = [];
    if (stage) {
      for (const id of stage.traits) {
        const t = getTrait(id);
        if (t?.hazard) this.hazardTraits.push(t);
      }
    }
    this.playerIds = sortedIds(this.state);
  }

  private arenaFor(room: RoomSpec, variant: number, index: number) {
    return roomArena(room, generateRoomWaves(room, new Rng(roomSeed(variant, index))));
  }

  private enterRoom(index: number): void {
    const stage = this.stage!;
    const room = stage.rooms[index]!;
    const w = this.world;
    const s = this.state;

    w.arenaHalfSize = room.halfSize;
    clearHazards(w);
    this.removeAll("projectile");
    this.placePlayers(room.halfSize);

    let hpMul = 1;
    let dmgMul = 1;
    let speedMul = 1;
    let gaugeMul = 1;
    for (const id of stage.traits) {
      const t = getTrait(id);
      if (!t) continue;
      hpMul *= t.enemyHpMul;
      dmgMul *= t.enemyDamageMul;
      speedMul *= t.enemySpeedMul;
      gaugeMul *= t.gaugeGainMul;
    }
    // Co-op: quái trâu hơn và đánh đau hơn theo số người chơi (một người thì hệ số là 1).
    const coop = coopEnemyScale(this.playerIds.length);
    s.enemyHpMul = hpMul * stage.baseHpMul * (1 + index * stage.hpGrowthPerRoom) * coop.hp;
    s.enemyDamageMul = dmgMul * stage.baseDamageMul * (1 + index * stage.damageGrowthPerRoom) * coop.damage;
    s.enemySpeedMul = speedMul;
    s.gaugeGainMul = gaugeMul;

    s.roomIndex = index;
    s.roomKind = room.kind;
    s.roomVariant = w.rng.int(0, 1000000);
    s.bossId = 0;
    s.doorX = 0;
    s.doorZ = 0;
    s.phaseTicks = 0;
    for (const pid of this.playerIds) {
      const rp = s.players[pid];
      if (rp) rp.offer = null;
    }
    this.updateTraitTimer();

    w.director.reset(this.arenaFor(room, s.roomVariant, index));
    w.emit({
      type: "roomEnter",
      tick: w.tick,
      index,
      total: s.roomTotal,
      kind: room.kind,
      halfSize: room.halfSize,
      variant: s.roomVariant,
    });
    s.phase = "fighting";
  }

  /** Người chơi còn sống xếp hàng ngang ở mép -Z, nhìn về +Z. Người đã gục chỉ bị kẹp vào trong phòng mới. */
  private placePlayers(halfSize: number): void {
    const alive: PlayerEntity[] = [];
    for (const pid of this.playerIds) {
      const p = this.world.getPlayerEntity(pid);
      if (!p) continue;
      if (p.action !== "dead") alive.push(p);
      else {
        const lim = halfSize - p.radius;
        teleport(p, clamp(p.x, -lim, lim), clamp(p.z, -lim, lim), p.fx, p.fz);
      }
    }
    const z = -halfSize + ROOM_TUNING.entryInset;
    alive.forEach((p, i) => {
      teleport(p, (i - (alive.length - 1) / 2) * LINE_SPACING, z, 0, 1);
      p.aimX = 0;
      p.aimZ = 1;
    });
  }

  // ---------------------------------------------------------------- các pha

  private updateFighting(): void {
    const s = this.state;
    s.stats.ticks++;
    if (s.roomKind === "boss" && this.bossDown()) {
      this.clearRoom();
      return;
    }
    if (this.world.director.phase === "clear") {
      this.clearRoom();
      return;
    }
    this.updateTraits();
  }

  /** Phòng boss: ghi bossId khi boss xuất hiện. Trả về true khi boss đã chết (quái còn lại bị xóa). */
  private bossDown(): boolean {
    const s = this.state;
    const w = this.world;
    if (s.bossId === 0) {
      for (const e of w.entities()) {
        if (e.kind === "enemy" && isBossArchetype(e.archetype)) {
          s.bossId = e.id;
          // Boss đứng giữa nửa trên của phòng (spawnZRatio), nhìn xuống phía người chơi vào.
          bossSpawnPoint(w, e.archetype, spawnAt);
          e.x = e.prevX = spawnAt.x;
          e.z = e.prevZ = spawnAt.z;
          e.fx = e.prevFx = 0;
          e.fz = e.prevFz = -1;
          break;
        }
      }
      return false;
    }
    const boss = w.getEntity(s.bossId);
    if (boss && boss.kind === "enemy") return false;
    s.bossId = 0;
    this.removeAll("enemy");
    return true;
  }

  private clearRoom(): void {
    const s = this.state;
    const w = this.world;
    w.emit({ type: "roomClear", tick: w.tick, index: s.roomIndex, kind: s.roomKind });
    s.stats.roomsCleared++;
    s.traitTimer = 0;
    // Phòng đã sạch thì bẫy còn treo (xác nổ, bẫy trait) không được gây sát thương lúc chọn phần thưởng.
    clearHazards(w);

    if (s.roomIndex >= s.roomTotal - 1) {
      this.removeAll("enemy");
      this.removeAll("projectile", "monsters");
      this.finish(true);
      return;
    }

    // Co-op: người gục tự đứng dậy để kịp chọn phần thưởng và sang phòng kế.
    if (this.playerIds.length > 1) reviveAllDowned(w, this.playerIds);
    for (const pid of this.playerIds) {
      const p = w.getPlayerEntity(pid);
      if (!p || p.action === "dead") continue;
      healPlayer(w, p, Math.round((REWARD_TUNING.healOnRoomClearPct + p.mods.roomHealAdd) * p.maxHp), "room");
      // Nghỉ chân: máu hồi tiếp trong lúc chọn phần thưởng và đi tới cửa (src/sim/run/recovery.ts).
      beginCalm(w, p);
    }
    s.phase = "reward";
    s.phaseTicks = 0;
  }

  private updateReward(commands: CommandFrame): void {
    const s = this.state;
    const w = this.world;
    const delay = Math.max(1, secondsToTicks(ROOM_TUNING.rewardDelaySec));
    if (s.phaseTicks < delay) return;
    if (s.phaseTicks === delay) {
      const rare = s.roomKind === "elite";
      for (const pid of this.playerIds) {
        const rp = s.players[pid];
        if (!rp) continue;
        const p = w.getPlayerEntity(pid);
        if (!p || p.action === "dead") {
          rp.offer = null;
          continue;
        }
        rp.offer = rollRewardChoices(w.rng, rp, rare);
        w.emit({
          type: "rewardOffer",
          tick: w.tick,
          playerId: pid,
          choices: rp.offer.map((c) => ({ ...c })),
          rare,
        });
      }
    }

    let open = false;
    for (const pid of this.playerIds) {
      const rp = s.players[pid];
      if (!rp || !rp.offer) continue;
      const p = w.getPlayerEntity(pid);
      if (!p || p.action === "dead") {
        rp.offer = null;
        continue;
      }
      const choice = (commands.get(pid)?.choice ?? 0) | 0;
      const pick = choice >= 1 ? rp.offer[choice - 1] : undefined;
      if (!pick) {
        open = true;
        continue;
      }
      rp.offer = null;
      applyReward(w, p, rp, pick.rewardId, pick.level);
    }
    if (open) return;

    const half = this.stage!.rooms[s.roomIndex]!.halfSize;
    s.doorX = 0;
    s.doorZ = half - ROOM_TUNING.doorInset;
    s.phase = "door";
    s.phaseTicks = 0;
    w.emit({ type: "doorOpen", tick: w.tick, x: s.doorX, z: s.doorZ });
  }

  private updateDoor(): void {
    const s = this.state;
    const r = ROOM_TUNING.doorRadius;
    for (const pid of this.playerIds) {
      const p = this.world.getPlayerEntity(pid);
      if (!p || p.action === "dead") continue;
      const dx = p.x - s.doorX;
      const dz = p.z - s.doorZ;
      if (dx * dx + dz * dz <= r * r) {
        this.enterRoom(s.roomIndex + 1);
        return;
      }
    }
  }

  private finish(victory: boolean): void {
    const s = this.state;
    const conds = this.stage!.stars;
    const stars = conds.map((c) => victory && this.starMet(c));
    s.result = { victory, stars };
    s.phase = victory ? "victory" : "defeat";
    s.phaseTicks = 0;
    s.traitTimer = 0;
    for (const pid of this.playerIds) {
      const rp = s.players[pid];
      if (rp) rp.offer = null;
    }
    this.world.emit({
      type: "runEnd",
      tick: this.world.tick,
      victory,
      stars: stars.slice(),
      stats: { ...s.stats, killsBy: { ...s.stats.killsBy } },
    });
  }

  private starMet(c: StarCondition): boolean {
    const st = this.state.stats;
    switch (c.kind) {
      case "clear":
        return true;
      case "time":
        return st.ticks <= c.seconds * SIM_HZ;
      case "damageTaken":
        return st.damageTaken <= c.max;
    }
  }

  // ---------------------------------------------------------------- bẫy trait

  /**
   * Phòng thường và tinh anh: mỗi trait có bẫy đặt một bẫy dưới chân từng người chơi còn sống mỗi intervalSec,
   * lần đầu sau một chu kỳ kể từ lúc vào phòng (đếm bằng phaseTicks). traitTimer là số tick tới lần đặt kế.
   */
  private updateTraits(): void {
    const s = this.state;
    if (s.roomKind === "boss" || this.hazardTraits.length === 0) {
      s.traitTimer = 0;
      return;
    }
    const w = this.world;
    for (const t of this.hazardTraits) {
      const hz = t.hazard!;
      const iv = Math.max(1, secondsToTicks(hz.intervalSec));
      if (s.phaseTicks % iv !== 0) continue;
      for (const pid of this.playerIds) {
        const p = w.getPlayerEntity(pid);
        if (!p || p.action === "dead") continue;
        addHazard(w, {
          kind: hz.kind,
          hits: "heroes",
          sourceId: 0,
          x: p.x,
          z: p.z,
          radius: hz.radius,
          delayTicks: secondsToTicks(hz.delaySec),
          damage: hz.damage,
          knockback: hz.knockback,
          hitstop: TRAIT_HAZARD_HITSTOP,
          stagger: 0,
          weight: 1,
          moveId: hz.kind,
        });
      }
    }
    this.updateTraitTimer();
  }

  private updateTraitTimer(): void {
    const s = this.state;
    if (s.roomKind === "boss" || this.hazardTraits.length === 0) {
      s.traitTimer = 0;
      return;
    }
    let next = Infinity;
    for (const t of this.hazardTraits) {
      const iv = Math.max(1, secondsToTicks(t.hazard!.intervalSec));
      next = Math.min(next, iv - (s.phaseTicks % iv));
    }
    s.traitTimer = next;
  }

  // ---------------------------------------------------------------- tiện ích

  private allPlayersDown(): boolean {
    for (const pid of this.playerIds) {
      const p = this.world.getPlayerEntity(pid);
      if (p && p.action !== "dead") return false;
    }
    return true;
  }

  /** Xóa mọi thực thể loại kind (tùy chọn chỉ của đội team), despawn reason "removed", theo thứ tự id. */
  private removeAll(kind: EntityKind, team?: Team): void {
    const ids: number[] = [];
    for (const e of this.world.entities()) {
      if (e.kind === kind && (team === undefined || e.team === team)) ids.push(e.id);
    }
    for (const id of ids) this.world.despawn(id, "removed");
  }
}

function sortedIds(state: RunState): number[] {
  return Object.keys(state.players)
    .map(Number)
    .sort((a, b) => a - b);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Đặt vị trí và hướng, đồng bộ prev để render không nội suy kéo lê, xóa vận tốc và đẩy lùi. */
function teleport(p: PlayerEntity, x: number, z: number, fx: number, fz: number): void {
  p.x = p.prevX = x;
  p.z = p.prevZ = z;
  p.fx = p.prevFx = fx;
  p.fz = p.prevFz = fz;
  p.vx = 0;
  p.vz = 0;
  p.kbX = 0;
  p.kbZ = 0;
}

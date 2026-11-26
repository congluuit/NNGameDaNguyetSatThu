// Đọc thời lượng các pha đòn của quái từ src/data/enemies.ts để animation gồng khớp với vạch báo.
// Đọc mềm (không ràng kiểu) vì bảng chỉ số thuộc tầng sim; thiếu thì dùng số mặc định.
import { ENEMIES } from "../../data/enemies";
import { COMBAT } from "../../data/moves";

export type AttackPhase = "windup" | "strike" | "recover";

const FALLBACK: Record<AttackPhase, number> = { windup: 0.6, strike: 0.2, recover: 0.5 };

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
}

/** Thời lượng một pha, giây. */
export function attackPhaseSeconds(archetype: string, attackId: string, phase: AttackPhase): number {
  const stats = (ENEMIES as unknown as Record<string, Record<string, unknown> | undefined>)[archetype];
  const attacks = stats?.["attacks"] as Record<string, Record<string, unknown> | undefined> | undefined;
  const atk = attacks?.[attackId];
  if (atk) {
    const v = num(atk[phase]) ?? num(atk[`${phase}Sec`]) ?? num(atk[`${phase}Time`]);
    if (v) return v;
  }
  return FALLBACK[phase];
}

/** Thời gian xuất hiện của quái, giây (trạng thái "spawn"). */
export function spawnSeconds(): number {
  return num((COMBAT as Record<string, unknown>)["enemySpawnSec"]) ?? 0.6;
}

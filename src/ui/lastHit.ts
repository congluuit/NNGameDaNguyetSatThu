import type { PresentationContext } from "../game/context";
import type { EntityId } from "../sim/core/entity";
import { t } from "./i18n";
import { escapeHtml } from "./runText";
import { enemyLabel, enemyTip } from "./storyText";

/** Kẻ ra đòn cuối: loại quái, hoặc bẫy của tầng. */
export interface FellBy {
  archetype: string;
  trap: boolean;
}

/** Dòng "gục dưới tay ai" (HTML, tên đã thoát), "" nếu không rõ. */
export function fellCauseHtml(f: FellBy | null): string {
  if (!f) return "";
  if (f.trap) return t("result.fellTrap");
  return f.archetype ? t("result.fellTo", { name: escapeHtml(enemyLabel(f.archetype)) }) : "";
}

/** Mẹo đánh loại quái vừa hạ người chơi (codex), "" nếu không có. */
export function fellTip(f: FellBy | null): string {
  return f?.archetype ? enemyTip(f.archetype) : "";
}

/** Khối nguyên nhân và mẹo dùng chung cho màn kết quả và màn chết ở sân thử. */
export function fellHtml(f: FellBy | null): string {
  const cause = fellCauseHtml(f);
  if (!cause) return "";
  const tip = fellTip(f);
  return `<div class="nst-fell"><div class="nst-fell-cause">${cause}</div>${
    tip ? `<p class="nst-fell-tip"><b>${t("result.tip")}</b>${escapeHtml(tip)}</p>` : ""
  }</div>`;
}

/**
 * Nhớ đòn cuối đánh trúng người chơi tại máy, để màn thua trả lời được hai câu: gục vì ai, và lần sau
 * nên làm gì (mẹo của loại quái đó trong codex). Đạn và bẫy mang id của quái đặt ra chúng, quái nổ khi
 * chết thì đã biến mất lúc bẫy nổ, nên loại quái tra qua bảng id ghi lại lúc quái xuất hiện.
 * sourceId 0 là bẫy của tầng (trait), không thuộc quái nào.
 */
export class LastHit {
  /** Loại quái của đòn cuối, "" nếu không rõ hoặc là bẫy của tầng. */
  archetype = "";
  /** Đòn cuối đến từ bẫy của tầng. */
  fromStage = false;
  private readonly kinds = new Map<EntityId, string>();
  private readonly offs: Array<() => void>;

  constructor(ctx: PresentationContext) {
    const kindOf = (id: EntityId): string => {
      const e = ctx.sim.getEntity(id);
      if (e?.kind === "enemy") {
        this.kinds.set(id, e.archetype);
        return e.archetype;
      }
      return this.kinds.get(id) ?? "";
    };
    this.offs = [
      ctx.bus.on("spawn", (e) => {
        if (e.kind === "enemy") kindOf(e.id);
      }),
      ctx.bus.on("hit", (e) => {
        if (e.damage <= 0) return;
        const me = ctx.sim.getPlayerEntity(ctx.localPlayer);
        if (!me || e.targetId !== me.id) return;
        this.fromStage = e.sourceId === 0;
        this.archetype = this.fromStage ? "" : kindOf(e.sourceId);
      }),
      ctx.bus.on("runStart", () => this.reset()),
    ];
  }

  /** Bản chụp đòn cuối, đưa cho màn kết quả (vẽ lại được khi đổi ngôn ngữ). */
  snapshot(): FellBy {
    return { archetype: this.archetype, trap: this.fromStage };
  }

  reset(): void {
    this.archetype = "";
    this.fromStage = false;
    this.kinds.clear();
  }

  dispose(): void {
    for (const off of this.offs) off();
  }
}

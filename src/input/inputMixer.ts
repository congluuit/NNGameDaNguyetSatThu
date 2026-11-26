import { emptyCommand } from "../sim/core/input";
import type { InputCommand } from "../sim/core/input";
import type { InputContext, InputSource } from "./types";

interface Entry {
  source: InputSource;
  priority: number;
  order: number;
}

/** Gộp nhiều nguồn input thành một InputCommand cho người chơi tại máy này. */
export class InputMixer {
  private entries: Entry[] = [];
  private counter = 0;

  /** priority cao hơn được hỏi trước (thắng phần aim). */
  add(source: InputSource, priority = 0): void {
    this.entries.push({ source, priority, order: this.counter++ });
    this.entries.sort((a, b) => b.priority - a.priority || a.order - b.order);
  }

  remove(source: InputSource): void {
    this.entries = this.entries.filter((e) => e.source !== source);
  }

  sample(ctx: InputContext, out: InputCommand = emptyCommand()): InputCommand {
    out.moveX = 0;
    out.moveZ = 0;
    out.aimX = 0;
    out.aimZ = 0;
    out.buttons = 0;
    for (const e of this.entries) e.source.contribute(out, ctx);

    const len2 = out.moveX * out.moveX + out.moveZ * out.moveZ;
    if (len2 > 1) {
      const inv = 1 / Math.sqrt(len2);
      out.moveX *= inv;
      out.moveZ *= inv;
    }
    for (const e of this.entries) e.source.endSample?.();
    return out;
  }

  reset(): void {
    for (const e of this.entries) e.source.reset?.();
  }

  dispose(): void {
    for (const e of this.entries) e.source.dispose();
    this.entries = [];
  }
}

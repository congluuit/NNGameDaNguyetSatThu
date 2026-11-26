import { REWARDS } from "../data/rewards";
import type { Game } from "../game/game";

/** Người chơi tại máy (khớp LOCAL_PLAYER trong game.ts). */
const LOCAL_PLAYER = 0;

/**
 * Công cụ thử lượt chơi Phase 2: hiện pha và phòng, bỏ qua phòng, tới phòng boss, tặng phần thưởng.
 * API của world.run do nhánh sim run cài nên gọi qua kiểm tra tồn tại lúc chạy.
 */

interface LooseRunState {
  phase?: string;
  roomIndex?: number;
  roomTotal?: number;
  roomKind?: string;
  doorX?: number;
  doorZ?: number;
}
interface LooseRun {
  state?: LooseRunState;
  skipRoom?: () => void;
  grantReward?: (playerId: number, rewardId: string) => void;
  /** Chưa có trong hợp đồng: nhảy thẳng tới phòng index (đề xuất cho nhánh sim run). */
  jumpToRoom?: (index: number) => void;
}
interface LoosePlayer {
  x: number;
  z: number;
  prevX?: number;
  prevZ?: number;
}
interface LooseWorld {
  run?: LooseRun;
  getPlayerEntity?: (pid: number) => LoosePlayer | undefined;
}

const KIND_LABEL: Record<string, string> = { normal: "thường", elite: "tinh anh", boss: "boss" };
const PHASE_LABEL: Record<string, string> = {
  idle: "sân thử",
  fighting: "đang đánh",
  reward: "chọn phần thưởng",
  door: "cửa mở",
  victory: "thắng",
  defeat: "thua",
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export interface RunToolsView {
  root: HTMLElement;
  refresh(): void;
  dispose(): void;
}

export function buildRunTools(game: Game, say: (msg: string) => void): RunToolsView {
  const world = game.world as unknown as LooseWorld;
  const root = el("div");
  root.appendChild(el("div", "hint", "Lượt chơi"));
  const info = el("div", "hint");
  root.appendChild(info);

  const row = el("div", "btns");
  const skipBtn = el("button", "", "Bỏ qua phòng");
  const bossBtn = el("button", "", "Tới phòng boss");
  row.append(skipBtn, bossBtn);
  root.appendChild(row);

  skipBtn.addEventListener("click", () => {
    const run = world.run;
    if (!run || typeof run.skipRoom !== "function") return say("Chưa có world.run.skipRoom");
    try {
      run.skipRoom();
      say("Đã dọn phòng hiện tại");
    } catch (err) {
      say(`Lỗi bỏ qua phòng: ${String(err)}`);
    }
  });

  // Tới phòng boss: dùng run.jumpToRoom nếu nhánh sim có, không thì tự lặp: dọn phòng,
  // chọn phần thưởng đầu (qua lệnh input của game), đưa người chơi vào cửa, tới khi vào phòng boss.
  let autoTimer = 0;
  const stopAuto = (msg = ""): void => {
    window.clearInterval(autoTimer);
    autoTimer = 0;
    bossBtn.classList.remove("on");
    if (msg) say(msg);
  };
  bossBtn.addEventListener("click", () => {
    const run = world.run;
    const s = run?.state;
    if (!run || !s) return say("Chưa có world.run");
    if (autoTimer) return stopAuto("Đã dừng tự qua phòng");
    const last = Math.max(0, (s.roomTotal ?? 1) - 1);
    if (typeof run.jumpToRoom === "function") {
      run.jumpToRoom(last);
      return say("Đã nhảy tới phòng boss");
    }
    if (s.phase === "idle") return say("Đang ở sân thử, chưa có lượt chơi");
    if (typeof run.skipRoom !== "function") return say("Chưa có world.run.skipRoom");
    bossBtn.classList.add("on");
    say("Đang tự qua phòng, bấm lần nữa để dừng");
    let steps = 0;
    let skippedRoom = -1;
    autoTimer = window.setInterval(() => {
      const st = run.state;
      if (!st || ++steps > 600) return stopAuto("Dừng: quá lâu chưa tới phòng boss");
      const idx = st.roomIndex ?? 0;
      if (idx >= last || st.phase === "victory" || st.phase === "defeat" || st.phase === "idle") {
        return stopAuto(idx >= last ? "Đã tới phòng boss" : "Dừng: lượt chơi đã kết thúc");
      }
      if (st.phase === "fighting" && skippedRoom !== idx) {
        skippedRoom = idx;
        run.skipRoom?.();
      } else if (st.phase === "reward") {
        // Game giữ lựa chọn chờ gửi trong trường riêng pendingChoice (1 đến 3).
        (game as unknown as { pendingChoice: number }).pendingChoice = 1;
      } else if (st.phase === "door") {
        const p = world.getPlayerEntity?.(LOCAL_PLAYER);
        if (p && st.doorX !== undefined && st.doorZ !== undefined) {
          p.x = st.doorX;
          p.z = st.doorZ;
          p.prevX = st.doorX;
          p.prevZ = st.doorZ;
        }
      }
    }, 100);
  });

  // Tặng phần thưởng
  const giftLine = el("div", "line");
  const sel = el("select");
  const groups: Record<string, HTMLOptGroupElement> = {};
  const groupName: Record<string, string> = { variant: "Biến thể chiêu", orb: "Vòng nguyên tố", stat: "Chỉ số" };
  for (const r of Object.values(REWARDS)) {
    let g = groups[r.category];
    if (!g) {
      g = document.createElement("optgroup");
      g.label = groupName[r.category] ?? r.category;
      groups[r.category] = g;
      sel.appendChild(g);
    }
    g.appendChild(new Option(r.name, r.id));
  }
  const giftBtn = el("button", "main", "Tặng");
  giftBtn.addEventListener("click", () => {
    const run = world.run;
    if (!run || typeof run.grantReward !== "function") return say("Chưa có world.run.grantReward");
    try {
      run.grantReward(LOCAL_PLAYER, sel.value);
      say(`Đã tặng ${REWARDS[sel.value]?.name ?? sel.value}`);
    } catch (err) {
      say(`Lỗi tặng: ${String(err)}`);
    }
    giftBtn.blur();
  });
  sel.addEventListener("change", () => sel.blur());
  giftLine.append(sel, giftBtn);
  root.appendChild(giftLine);

  let infoText = "";
  const refresh = (): void => {
    const run = world.run;
    const s = run?.state;
    let text = "Chưa có world.run";
    if (s) {
      const phase = s.phase ?? "?";
      text = `Pha: ${PHASE_LABEL[phase] ?? phase}`;
      if (phase !== "idle" && (s.roomTotal ?? 0) > 0) {
        text += `, phòng ${(s.roomIndex ?? 0) + 1} / ${s.roomTotal} (${KIND_LABEL[s.roomKind ?? ""] ?? s.roomKind})`;
      }
    }
    if (text !== infoText) {
      infoText = text;
      info.textContent = text;
    }
    skipBtn.classList.toggle("na", typeof run?.skipRoom !== "function");
    bossBtn.classList.toggle("na", !s);
    giftBtn.classList.toggle("na", typeof run?.grantReward !== "function");
  };
  refresh();
  return { root, refresh, dispose: () => stopAuto() };
}

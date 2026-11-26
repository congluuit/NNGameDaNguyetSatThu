/**
 * Phần ngoài trận của trang thử HUD: MetaApi thật trên kho bộ nhớ (createMeta(memoryStorage())),
 * AppState giả có đổi màn, và tiến trình mẫu để trại lửa, chọn ải, màn kết quả có thứ để hiện.
 * Scene: camp (trại lửa), stages (màn chọn ải), settings (cài đặt), equip, sigil, chest, codex, loot (thắng kèm đồ rơi).
 * Thêm ?lang=en để xem tiếng Anh, ?fresh để bắt đầu từ file lưu mới tinh.
 */
import type { AppMode, AppState } from "../game/context";
import { createMeta, memoryStorage } from "../meta";
import type { MetaApi, RunLoot } from "../meta/types";
import type { RunStats } from "../sim/run/runState";
import { SIM_HZ } from "../sim/core/constants";
import { setLang } from "./i18n";

export interface DemoApp extends AppState {
  setMode(mode: AppMode): void;
  setStage(id: string): void;
  setLoot(loot: RunLoot | null): void;
}

export function createDemoApp(initial: AppMode): DemoApp {
  let mode: AppMode = initial;
  let stageId = "1-1";
  let loot: RunLoot | null = null;
  const fns = new Set<(m: AppMode) => void>();
  return {
    get mode() {
      return mode;
    },
    get stageId() {
      return stageId;
    },
    get lastLoot() {
      return loot;
    },
    onMode(fn) {
      fns.add(fn);
      return () => fns.delete(fn);
    },
    setMode(m) {
      if (m === mode) return;
      mode = m;
      for (const fn of Array.from(fns)) fn(m);
    },
    setStage(id) {
      stageId = id;
    },
    setLoot(l) {
      loot = l;
    },
  };
}

function stats(min: number, taken: number): RunStats {
  return { ticks: Math.round(min * 60 * SIM_HZ), kills: 180, damageDealt: 42000, damageTaken: taken, maxCombo: 64, roomsCleared: 10 } as RunStats;
}

/** File lưu thật trong bộ nhớ, có sẵn tiến trình mẫu (trừ khi ?fresh). Ngôn ngữ theo cài đặt như game thật. */
export async function createDemoMeta(params: URLSearchParams): Promise<MetaApi> {
  const meta = await createMeta(memoryStorage(), { seed: 20261116, saveDelayMs: 50 });
  if (!params.has("fresh")) {
    // Qua 1-1 hai lần (đủ 3 sao), 1-2 một lần (1 sao): có sao, vàng, mảnh ấn, đồ trong túi, quà mốc 3 sao chờ nhận.
    meta.applyRunResult("1-1", true, [true, true, false], stats(7.4, 260));
    meta.applyRunResult("1-1", true, [true, false, true], stats(8.6, 180));
    meta.applyRunResult("1-2", true, [true, false, false], stats(9.1, 300));
  }
  // Trang thử HUD không cần tự chiếu tranh truyện mỗi lần mở (trừ ?fresh): đánh dấu đã xem phần chương 1.
  if (!params.has("fresh")) for (const id of ["prologue", "ch1Intro"]) meta.markSeen(id);
  const lang = params.get("lang");
  if (lang === "en" || lang === "vi") meta.setSetting("lang", lang);
  setLang(meta.data.settings.lang);
  meta.onChange(() => setLang(meta.data.settings.lang));
  return meta;
}

/** Scene mở vào trại lửa (ctx.app.mode = "camp"). */
export const CAMP_SCENES = ["camp", "stages", "settings", "equip", "sigil", "chest", "codex"];

/** Mở sẵn màn phủ theo scene bằng cách bấm nút thật trên giao diện. */
export function openDemoScene(scene: string | null): void {
  if (scene && CAMP_SCENES.includes(scene) && scene !== "camp") {
    (document.querySelector(`.nst-camp-shell [data-open="${scene}"]`) as HTMLElement | null)?.click();
  }
  if (scene === "runset") (document.querySelector(".nst-run-gear") as HTMLElement | null)?.click();
}

/** Kết thúc ngay mọi hoạt ảnh (ảnh chụp headless không bị bắt giữa chừng). Biểu ngữ, màn giới thiệu giữ ở giữa chừng. */
export function settleAnimations(): void {
  const settle = (): void => {
    for (const a of document.getAnimations()) {
      try {
        const target = (a.effect as KeyframeEffect | null)?.target;
        if (target instanceof HTMLElement && (target.matches(".nst-intro") || target.matches(".nst-banner"))) {
          a.pause();
          a.currentTime = Number(a.effect?.getTiming().duration ?? 0) * 0.4;
          continue;
        }
        a.finish();
      } catch {
        // Hoạt ảnh lặp vô hạn không kết thúc được, bỏ qua.
      }
    }
  };
  settle();
  setTimeout(settle, 50);
  setTimeout(settle, 300);
}

import { Game } from "./game/game";
import { browserStorage, createMeta } from "./meta";
import { setupPwa } from "./pwa/guide";
import { initAutoUpdate } from "./pwa/update";

setupPwa();

const canvas = document.getElementById("game-canvas");
if (!(canvas instanceof HTMLCanvasElement)) throw new Error("Không tìm thấy #game-canvas");

// ?seed=123 để chạy lại đúng một bố cục. ?debug để mở window.__nst cả ở bản build.
const params = new URLSearchParams(location.search);
const seedParam = params.get("seed");
const seed = seedParam !== null && /^\d+$/.test(seedParam) ? Number(seedParam) : undefined;

// ?trial chạy sân thử Phase 1 (năm đợt quái) thay cho lượt chơi.
const trial = params.has("trial");
// ?run vào thẳng lượt chơi, bỏ qua trại lửa (công cụ thử).
const skipCamp = params.has("run");
const meta = await createMeta(browserStorage());
const game = new Game(canvas, seed === undefined ? { trial, meta, skipCamp } : { seed, trial, meta, skipCamp });
game.start();
canvas.focus();

// Bản deploy mới: tải lại khi đang ở trại lửa (hoặc màn nạp) và không ở trong phòng co-op, không cắt ngang lượt chơi.
initAutoUpdate({
  canApply: () => game.app.mode !== "run" && game.coop.session.state.status === "idle",
  onStateChange: (fn) => {
    const offMode = game.app.onMode(fn);
    const offCoop = game.coop.session.onChange(fn);
    return () => {
      offMode();
      offCoop();
    };
  },
});

// Công cụ dev (window.__nst, bảng chỉnh và nút "Chỉnh" ở góc phải trên) chỉ có khi chạy `npm run dev`.
// Bản deploy không nạp, trừ khi mở kèm ?debug hoặc ?tune để thử trên máy thật.
const devTools = import.meta.env.DEV || params.has("debug") || params.has("tune");
if (devTools) {
  void import("./debug/devHandle").then((m) => m.exposeDevHandle(game));
}
// Bảng chỉnh: phím ` để ẩn hiện.
let disposePanel = (): void => {};
if (devTools) {
  void import("./debug/tuningPanel").then((m) => {
    disposePanel = m.createTuningPanel(game);
  });
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    disposePanel();
    game.dispose();
  });
}

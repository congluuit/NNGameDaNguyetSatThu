/**
 * Trang thử sandbox/camp-demo.html: dựng cả vỏ trại lửa (nút, nhân vật phụ, mọi màn phủ, tranh truyện) trên nền lửa trại
 * giả, không cần Babylon. MetaApi giả (fakeMeta.ts), AppState giả có đổi màn, xuất chinh chỉ ghi chú rồi về trại.
 * Tham số URL:
 *   ?screen=equip|sigil|stages|chest|codex|settings  mở sẵn một màn
 *   ?tab=enemy|item|memory   thẻ mở sẵn của Codex
 *   ?ch=1|2|3                chương mở sẵn ở màn chọn ải (bấm nút chương)
 *   ?open=1|10               mở rương ngay (màn chest) để xem diễn kết quả
 *   ?talk=smith|keeper|merchant  mở sẵn hộp thoại
 *   ?story=prologue|ch1Intro...  chiếu sẵn một tranh truyện
 *   ?win=1-3                 giả thắng một ải rồi về trại (thử tranh khép chương)
 *   ?result=2-2              màn kết quả sau khi thắng ải này (thử tinh thể, mảnh ký ức vừa mở)
 *   ?fill                    điền chữ mẫu vào dữ liệu còn rỗng (sampleContent.ts)
 *   ?blank                   xóa chữ nội dung lúc chạy, thử giao diện khi dữ liệu rỗng (xem bằng tiếng Việt)
 *   ?fresh                   file lưu mới tinh (prologue tự hiện nếu có nội dung)
 *   ?lang=en                 tiếng Anh (phím L đổi qua lại)
 *   ?sel=<uid>|bag, ?node=<id>  chọn sẵn món đồ, nút ấn
 *   ?gold=0&shard=0&crystal=0   đổi tài nguyên ban đầu, ?since=29 số rương kể từ lần ra Sử thi
 *   ?bag=60                  số món trong túi
 *   ?meta=real               dùng createMeta(memoryStorage()) thật nếu nhánh meta đã cài, lỗi thì quay về bản giả
 *   ?still                   tắt hoạt ảnh (chụp ảnh)
 */
import "../../../fonts";
import "../../../hud.css";
import "../../../run.css";
import type { AppMode, AppState, PresentationContext } from "../../../../game/context";
import { createMeta, memoryStorage } from "../../../../meta";
import type { MetaApi } from "../../../../meta/types";
import { getLang, setLang } from "../../../i18n";
import { ResultScreen } from "../../../resultScreen";
import { SIM_HZ } from "../../../../sim/core/constants";
import type { RunStats } from "../../../../sim/run/runState";
import { createCampShell } from "../../index";
import type { CampScreenName } from "../../index";
import { soloCoop } from "../../../../net/solo";
import { createFakeMeta } from "./fakeMeta";
import { blankContent, fillSampleContent } from "./sampleContent";

const params = new URLSearchParams(location.search);
const num = (k: string): number | undefined => (params.has(k) ? Number(params.get(k)) : undefined);
const host = document.getElementById("camp-host") as HTMLElement;
const bar = document.getElementById("demo-bar") as HTMLElement;
const note = document.getElementById("demo-note") as HTMLElement;

if (params.has("blank")) blankContent();
if (params.has("fill")) fillSampleContent();
if (params.has("still")) document.documentElement.classList.add("still");
if (params.get("lang") === "en") setLang("en");
document.documentElement.classList.add("nst-mode-camp");

async function makeMeta(): Promise<{ meta: MetaApi; kind: string }> {
  if (params.get("meta") === "real") {
    try {
      return { meta: await createMeta(memoryStorage()), kind: "createMeta thật" };
    } catch (e) {
      console.warn("createMeta chưa dùng được, quay về MetaApi giả:", e);
      return { meta: fakeFromParams(), kind: `MetaApi giả (createMeta lỗi: ${(e as Error).message})` };
    }
  }
  return { meta: fakeFromParams(), kind: "MetaApi giả" };
}

function fakeFromParams(): MetaApi {
  const o: Parameters<typeof createFakeMeta>[0] = {};
  const g = num("gold");
  const s = num("shard");
  const c = num("crystal");
  const b = num("bag");
  const since = num("since");
  if (g !== undefined) o.gold = g;
  if (s !== undefined) o.shard = s;
  if (c !== undefined) o.crystal = c;
  if (b !== undefined) o.bagItems = b;
  if (since !== undefined) o.sinceEpic = since;
  if (params.has("fresh")) o.progress = "fresh";
  return createFakeMeta(o);
}

interface DemoApp extends AppState {
  setMode(m: AppMode): void;
}

function demoApp(): DemoApp {
  let mode: AppMode = "camp";
  const fns = new Set<(m: AppMode) => void>();
  return {
    get mode() {
      return mode;
    },
    stageId: "",
    lastLoot: null,
    onMode(fn) {
      fns.add(fn);
      return () => fns.delete(fn);
    },
    setMode(m) {
      if (m === mode) return;
      mode = m;
      document.documentElement.classList.toggle("nst-mode-camp", m === "camp");
      for (const fn of Array.from(fns)) fn(m);
    },
  };
}

async function main(): Promise<void> {
  const { meta, kind } = await makeMeta();
  note.textContent = kind;
  const app = demoApp();
  /** Giả một lượt chơi: rời trại, thắng ải (nếu ?win hoặc nút), rồi về trại sau một nhịp. */
  const fakeRun = (stageId: string, win: boolean): void => {
    note.textContent = `startRun(${stageId})`;
    app.setMode("run");
    if (win) meta.applyRunResult(stageId, true, [true, true, false], { ticks: 30000 } as never);
    window.setTimeout(() => app.setMode("camp"), 400);
  };
  const ctx = {
    meta,
    uiRoot: host,
    app,
    coop: soloCoop(),
    actions: {
      startRun: (id: string) => fakeRun(id, false),
      returnToCamp: () => app.setMode("camp"),
      restartRun: () => undefined,
      chooseReward: () => undefined,
      setPaused: () => undefined,
    },
  } as unknown as PresentationContext;
  const shell = createCampShell(ctx);

  // Thanh thử chỉ hiện khi không có màn phủ nào mở.
  const campRoot = host.querySelector(".nst-camp") as HTMLElement;
  new MutationObserver(() => bar.classList.toggle("hide", campRoot.classList.contains("screen-open") || shell.story.isOpen())).observe(campRoot, {
    attributes: true,
    subtree: true,
    attributeFilter: ["class"],
  });
  bar.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button[data-act]");
    if (!b) return;
    const act = b.dataset.act!;
    if (act === "lang") setLang(getLang() === "vi" ? "en" : "vi");
    else if (act === "story") void shell.story.play("prologue", { replay: true });
    else if (act === "win") fakeRun(params.get("win") || "2-3", true);
    else shell.open(act as CampScreenName);
  });
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyL") setLang(getLang() === "vi" ? "en" : "vi");
  });

  const start = params.get("screen") as CampScreenName | null;
  if (start) shell.open(start);
  const click = (sel: string): void => host.querySelector<HTMLElement>(sel)?.click();
  // Chọn sẵn bằng cách chạm giả (đi qua đúng đường xử lý của màn).
  const sel = params.get("sel");
  if (start === "equip" && sel) {
    const target =
      sel === "bag"
        ? host.querySelector<HTMLElement>(".nst-eq-grid .nst-eq-item")
        : (host.querySelector<HTMLElement>(`[data-uid="${sel}"]`) ?? host.querySelector<HTMLElement>(`.nst-eq-slot[data-slot="${sel}"]`));
    target?.click();
  }
  const node = params.get("node");
  if (start === "sigil" && node) click(`.nst-sg-node[data-id="${node}"]`);
  const tab = params.get("tab");
  if (start === "codex" && tab) click(`.nst-cx-tabs [data-tab="${tab}"]`);
  const ch = num("ch");
  if (start === "stages" && ch) click(`.nst-st-ch[data-ch="${ch - 1}"]`);
  const openN = params.get("open");
  if (start === "chest" && openN) click(`.nst-ch-buy [data-count="${openN === "10" ? 10 : 1}"]`);
  const talk = params.get("talk");
  if (talk === "smith" || talk === "keeper" || talk === "merchant") shell.talk(talk);
  const story = params.get("story");
  if (story) void shell.story.play(story, { replay: true });
  if (params.has("win")) fakeRun(params.get("win") || "1-3", true);

  const resultStage = params.get("result");
  if (resultStage) showResult(meta, app, resultStage);

  (window as unknown as Record<string, unknown>).__campDemo = { meta, shell, app, setLang, fakeRun };
}

/** Màn kết quả thắng ải (như game thật: ghi kết quả vào meta trước, màn kết quả đọc lastLoot). */
function showResult(meta: MetaApi, app: DemoApp, stageId: string): void {
  const hud = document.createElement("div");
  hud.className = "nst-hud";
  host.appendChild(hud);
  const stats = { ticks: 8 * 60 * SIM_HZ + 23 * SIM_HZ, kills: 214, damageDealt: 48230, damageTaken: 184, maxCombo: 87, roomsCleared: 10 } as RunStats;
  const loot = meta.applyRunResult(stageId, true, [true, true, false], stats);
  app.setMode("run");
  bar.style.display = "none";
  const screen = new ResultScreen(hud, {
    restart: () => undefined,
    toCamp: () => {
      screen.hide();
      bar.style.display = "";
      app.setMode("camp");
    },
    loot: () => loot,
  });
  screen.show({ victory: true, stars: [true, true, false], stats, stageId, roomIndex: 9, roomTotal: 10, player: null });
}

void main();

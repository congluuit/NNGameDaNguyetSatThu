/**
 * Màn cài đặt. Âm lượng hiệu ứng và nhạc (0 đến 100), chất lượng đồ họa (kèm một dòng giải thích),
 * khung hình mỗi giây (theo màn hình, 60, 30, kèm tần số màn hình đo được), ngôn ngữ, rung, dòng FPS và độ trễ mạng.
 * Hai cột nằm trong một vùng cuộn dọc, màn thấp (điện thoại ngang) vẫn kéo xuống được tới nút cuối. Mọi thay đổi gọi meta.setSetting, game nghe meta.onChange nên có hiệu lực ngay.
 * Ở trại lửa có thêm phần file lưu: xuất (chuỗi chọn được, nút chép), nhập (ô dán, báo lỗi), xóa (bấm
 * xác nhận hai lần). Trong lượt chơi (inRun) thay phần file lưu bằng nút "Về trại" có xác nhận.
 */
import "./settings.css";
import { displayHz } from "../../game/frameRate";
import type { FpsCap, Lang, Quality, Settings } from "../../meta/types";
import { onLangChange, t } from "../i18n";
import { CAMP_ICONS } from "./campIcons";
import { createScreenFrame, setText } from "./screenFrame";
import type { Toast } from "./toast";
import type { CampScreen, CampScreenDeps } from "./types";

export interface SettingsOptions {
  /** Mở trong lượt chơi: bỏ phần file lưu, thêm nút về trại. */
  inRun: boolean;
  toast: Toast;
}

const QUALITIES: readonly Quality[] = ["low", "mid", "high"];
const FPS_CAPS: readonly FpsCap[] = [0, 60, 30];
const LANGS: readonly { id: Lang; label: string }[] = [
  { id: "vi", label: "Tiếng Việt" },
  { id: "en", label: "English" },
];
/** Thời gian giữ trạng thái "bấm lần nữa" trước khi tự hủy, ms. */
const ARM_MS = 3500;

type View = "main" | "export" | "import";
/** Cài đặt bật tắt bằng công tắc tròn: khóa trong Settings và khóa chữ của dòng. */
const SWITCHES = [
  { key: "vibration", label: "set.vibration" },
  { key: "showStats", label: "set.showStats" },
] as const;

export function createSettingsScreen(deps: CampScreenDeps, opts: SettingsOptions): CampScreen {
  const { ctx } = deps;
  const meta = ctx.meta;
  const toast = opts.toast;
  const f = createScreenFrame(deps.host, `nst-set${opts.inRun ? " in-run" : ""}`, () => deps.requestClose());
  f.body.innerHTML = `<div class="nst-set-main nst-camp-scroll">
      <div class="nst-set-col">
        <div class="nst-camp-card nst-set-card">
          <div class="nst-camp-card-title" data-t="set.audio"></div>
          <div class="nst-set-row nst-set-slider"><span class="nst-set-name" data-t="set.sfx"></span>
            <input type="range" min="0" max="100" step="1" data-k="sfxVolume"><b data-v="sfxVolume"></b></div>
          <div class="nst-set-row nst-set-slider"><span class="nst-set-name" data-t="set.music"></span>
            <input type="range" min="0" max="100" step="1" data-k="musicVolume"><b data-v="musicVolume"></b></div>
          <div class="nst-set-note" data-t="set.musicNote"></div>
          <div class="nst-set-row nst-set-toggle"><span class="nst-set-name" data-t="set.vibration"></span>
            <button type="button" class="nst-camp-switch" data-k="vibration" role="switch"></button></div>
        </div>
        ${opts.inRun ? "" : `<div class="nst-camp-card nst-set-card nst-set-save">
          <div class="nst-camp-card-title" data-t="set.save"></div>
          <div class="nst-set-btns">
            <button type="button" class="nst-camp-btn ghost small" data-act="export">${CAMP_ICONS.export}<span data-t="set.export"></span></button>
            <button type="button" class="nst-camp-btn ghost small" data-act="import">${CAMP_ICONS.import}<span data-t="set.import"></span></button>
            <button type="button" class="nst-camp-btn danger small" data-act="reset">${CAMP_ICONS.trash}<span class="nst-set-reset"></span></button>
          </div></div>`}
      </div>
      <div class="nst-set-col">
        <div class="nst-camp-card nst-set-card">
          <div class="nst-camp-card-title" data-t="set.display"></div>
          <div class="nst-camp-label" data-t="set.quality"></div>
          <div class="nst-camp-seg" data-seg="quality">${QUALITIES.map((q) => `<button type="button" data-val="${q}" data-t="set.q.${q}"></button>`).join("")}</div>
          <div class="nst-set-qdesc"></div>
          <div class="nst-camp-label" data-t="set.fps"></div>
          <div class="nst-camp-seg" data-seg="fps">${FPS_CAPS.map((v) => `<button type="button" data-val="${v}" data-t="set.fps.${v}"></button>`).join("")}</div>
          <div class="nst-set-qdesc nst-set-fpsdesc"></div>
          <div class="nst-camp-label" data-t="set.lang"></div>
          <div class="nst-camp-seg" data-seg="lang">${LANGS.map((l) => `<button type="button" data-val="${l.id}" lang="${l.id}">${l.label}</button>`).join("")}</div>
          <div class="nst-set-row nst-set-toggle"><span class="nst-set-name" data-t="set.showStats"></span>
            <button type="button" class="nst-camp-switch" data-k="showStats" role="switch"></button></div>
        </div>
        ${opts.inRun ? `<div class="nst-camp-card nst-set-card nst-set-leave">
          <div class="nst-set-note" data-t="set.leaveNote"></div>
          <button type="button" class="nst-camp-btn danger" data-act="leave">${CAMP_ICONS.camp}<span class="nst-set-leavelabel"></span></button>
        </div>` : ""}
      </div>
    </div>
    <div class="nst-camp-card nst-set-sub">
      <div class="nst-camp-card-title nst-set-subtitle"></div>
      <div class="nst-set-note nst-set-subhint"></div>
      <textarea class="nst-set-text" spellcheck="false" autocomplete="off"></textarea>
      <div class="nst-set-suberr"></div>
      <div class="nst-set-btns">
        <button type="button" class="nst-camp-btn ghost small" data-act="back">${CAMP_ICONS.back}<span data-t="set.back"></span></button>
        <button type="button" class="nst-camp-btn small" data-act="copy">${CAMP_ICONS.copy}<span data-t="set.copy"></span></button>
        <button type="button" class="nst-camp-btn small" data-act="doImport">${CAMP_ICONS.import}<span data-t="set.importGo"></span></button>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(sel: string): T => f.body.querySelector(sel) as T;
  const text = q<HTMLTextAreaElement>(".nst-set-text");
  const subErr = q<HTMLElement>(".nst-set-suberr");
  let view: View = "main";
  let resetArm = 0;
  let leaveArm = 0;
  let armTimer = 0;

  // ---- vẽ ----
  function relang(): void {
    setText(f.kicker, t(opts.inRun ? "set.kickerRun" : "set.kicker"));
    setText(f.title, view === "main" ? t("set.title") : t(view === "export" ? "set.exportTitle" : "set.importTitle"));
    f.close.setAttribute("aria-label", t("set.back"));
    f.body.querySelectorAll<HTMLElement>("[data-t]").forEach((el) => setText(el, t(el.dataset.t!)));
    setText(q(".nst-set-subtitle"), t(view === "export" ? "set.exportTitle" : "set.importTitle"));
    setText(q(".nst-set-subhint"), t(view === "export" ? "set.exportHint" : "set.importHint"));
    text.placeholder = view === "import" ? t("set.importHint") : "";
    renderArm();
    sync();
  }

  function renderArm(): void {
    const reset = f.body.querySelector<HTMLElement>(".nst-set-reset");
    if (reset) setText(reset, t(resetArm === 0 ? "set.reset" : resetArm === 1 ? "set.resetArm1" : "set.resetArm2"));
    f.body.querySelector('[data-act="reset"]')?.classList.toggle("armed", resetArm > 0);
    const leave = f.body.querySelector<HTMLElement>(".nst-set-leavelabel");
    if (leave) setText(leave, t(leaveArm === 0 ? "set.leave" : "set.leaveArm"));
    f.body.querySelector('[data-act="leave"]')?.classList.toggle("armed", leaveArm > 0);
  }

  /** Đưa giá trị trong file lưu lên các ô (không đè ô người chơi đang kéo). */
  function sync(): void {
    const s = meta.data.settings;
    for (const key of ["sfxVolume", "musicVolume"] as const) {
      const v = Math.round(s[key] * 100);
      const input = q<HTMLInputElement>(`input[data-k="${key}"]`);
      if (document.activeElement !== input && input.value !== String(v)) input.value = String(v);
      input.style.setProperty("--fill", `${v}%`);
      setText(q(`[data-v="${key}"]`), String(v));
    }
    for (const { key, label } of SWITCHES) {
      const sw = q<HTMLButtonElement>(`[data-k="${key}"]`);
      sw.classList.toggle("on", s[key]);
      sw.setAttribute("aria-checked", String(s[key]));
      sw.setAttribute("aria-label", t(label));
    }
    f.body.querySelectorAll<HTMLElement>('[data-seg="quality"] button').forEach((b) => b.classList.toggle("on", b.dataset.val === s.quality));
    f.body.querySelectorAll<HTMLElement>('[data-seg="lang"] button').forEach((b) => b.classList.toggle("on", b.dataset.val === s.lang));
    setText(q(".nst-set-qdesc"), t(`set.q.${s.quality}Desc`));
    f.body.querySelectorAll<HTMLElement>('[data-seg="fps"] button').forEach((b) => b.classList.toggle("on", Number(b.dataset.val) === s.fpsCap));
    const hz = displayHz();
    let fps = t(`set.fpsNote${s.fpsCap}`);
    if (hz > 0) fps += ` ${t("set.fpsNote", { hz })}`;
    if (hz > 0 && hz <= 65 && s.fpsCap === 0) fps += ` ${t("set.fpsLow")}`;
    setText(q(".nst-set-fpsdesc"), fps);
  }

  function setView(v: View): void {
    view = v;
    f.root.classList.toggle("sub", v !== "main");
    f.root.dataset.view = v;
    subErr.textContent = "";
    if (v === "export") {
      text.readOnly = true;
      text.value = meta.exportString();
    } else if (v === "import") {
      text.readOnly = false;
      text.value = "";
    }
    relang();
    if (v === "export") {
      text.focus({ preventScroll: true });
      text.select();
    } else if (v === "import") {
      text.focus({ preventScroll: true });
    }
  }

  function disarm(): void {
    window.clearTimeout(armTimer);
    resetArm = 0;
    leaveArm = 0;
    renderArm();
  }

  function armLater(): void {
    window.clearTimeout(armTimer);
    armTimer = window.setTimeout(disarm, ARM_MS);
    renderArm();
  }

  function set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    if (meta.data.settings[key] !== value) meta.setSetting(key, value);
    sync();
  }

  async function copy(): Promise<void> {
    text.focus({ preventScroll: true });
    text.select();
    try {
      await navigator.clipboard.writeText(text.value);
      toast.show(t("set.copied"));
    } catch {
      // Trang không an toàn (http) thì chép kiểu cũ.
      const ok = typeof document.execCommand === "function" && document.execCommand("copy");
      toast.show(t(ok ? "set.copied" : "set.copyFail"), !ok);
    }
  }

  // ---- thao tác ----
  f.body.addEventListener("input", (e) => {
    const input = e.target as HTMLInputElement;
    const key = input.dataset.k;
    if (key === "sfxVolume" || key === "musicVolume") set(key, Number(input.value) / 100);
  });
  f.body.addEventListener("change", (e) => {
    // Thả thanh trượt: bỏ focus để lần sync sau ghi đè được.
    (e.target as HTMLElement).blur?.();
  });
  f.body.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const seg = el.closest<HTMLElement>("[data-seg] button");
    if (seg) {
      const kind = seg.parentElement!.dataset.seg;
      if (kind === "quality") set("quality", seg.dataset.val as Quality);
      if (kind === "lang") set("lang", seg.dataset.val as Lang);
      if (kind === "fps") set("fpsCap", Number(seg.dataset.val) as FpsCap);
      return;
    }
    const toggle = SWITCHES.find(({ key }) => el.closest(`[data-k="${key}"]`));
    if (toggle) {
      set(toggle.key, !meta.data.settings[toggle.key]);
      return;
    }
    const act = el.closest<HTMLElement>("[data-act]")?.dataset.act;
    switch (act) {
      case "export":
        setView("export");
        break;
      case "import":
        setView("import");
        break;
      case "back":
        setView("main");
        break;
      case "copy":
        void copy();
        break;
      case "doImport": {
        const raw = text.value.trim();
        if (!raw) {
          subErr.textContent = t("set.importEmpty");
          return;
        }
        const r = meta.importString(raw);
        if (r.ok) {
          toast.show(t("set.importOk"));
          setView("main");
        } else {
          subErr.textContent = t("set.importBad");
          toast.show(t("set.importBad"), true);
        }
        break;
      }
      case "reset":
        if (resetArm < 2) {
          resetArm++;
          armLater();
        } else {
          disarm();
          meta.resetAll();
          toast.show(t("set.resetDone"));
        }
        break;
      case "leave":
        if (leaveArm < 1) {
          leaveArm = 1;
          armLater();
        } else {
          disarm();
          deps.requestClose();
          ctx.actions.returnToCamp();
        }
        break;
    }
  });
  // Ô chữ: cho chọn và gõ, phím không lọt xuống game.
  text.addEventListener("keydown", (e) => {
    if (e.code !== "Escape") e.stopPropagation();
  });

  const offs = [
    meta.onChange(() => {
      if (f.isOpen()) sync();
    }),
    onLangChange(() => {
      if (f.isOpen()) relang();
    }),
  ];

  return {
    open(): void {
      disarm();
      // Sân thử không có trại để về.
      if (opts.inRun) f.root.classList.toggle("no-leave", ctx.sim.run.state.phase === "idle");
      setView("main");
      q<HTMLElement>(".nst-set-main").scrollTop = 0;
      f.setOpen(true);
    },
    close(): void {
      disarm();
      text.value = "";
      f.setOpen(false);
    },
    isOpen: () => f.isOpen(),
    dispose(): void {
      for (const off of offs) off();
      window.clearTimeout(armTimer);
      f.root.remove();
    },
  };
}


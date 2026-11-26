import "./tuning.css";
import * as arenasData from "../data/arenas";
import * as enemiesData from "../data/enemies";
import * as heroesData from "../data/heroes";
import * as movesData from "../data/moves";
import * as recoveryData from "../data/recovery";
import type { Game } from "../game/game";
import { buildFields, deepAssign, fillMissing, isObj, snapshot } from "./tuningFields";
import type { FieldsView } from "./tuningFields";
import { buildTools } from "./tuningTools";

/**
 * Lấy mọi bảng dữ liệu (export dạng object) trong src/data. Duyệt module nên khi thêm
 * bảng mới (đòn quái, đợt quái...) là bảng chỉnh tự có, không phải sửa ở đây.
 * Khóa là "TÊN_EXPORT", trùng tên giữa các module thì thêm tiền tố module.
 */
function collectTables(): Record<string, unknown> {
  const mods: Array<[string, Record<string, unknown>]> = [
    ["moves", movesData as unknown as Record<string, unknown>],
    ["heroes", heroesData as unknown as Record<string, unknown>],
    ["enemies", enemiesData as unknown as Record<string, unknown>],
    ["arenas", arenasData as unknown as Record<string, unknown>],
    ["recovery", recoveryData as unknown as Record<string, unknown>],
  ];
  const out: Record<string, unknown> = {};
  for (const [mod, ns] of mods) {
    for (const key of Object.keys(ns)) {
      const v = ns[key];
      if (!isObj(v)) continue;
      out[key in out ? `${mod}.${key}` : key] = v;
    }
  }
  return out;
}

function isTyping(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t instanceof HTMLInputElement) return t.type === "text" || t.type === "number";
  return t.isContentEditable || t.tagName === "TEXTAREA";
}

/** Bảng chỉnh trực tiếp và công cụ thử. Phím ` hoặc nút góc phải trên để ẩn hiện. Trả về hàm hủy. */
export function createTuningPanel(game: Game): () => void {
  const tables = collectTables();
  const original = snapshot(tables);

  const toggleBtn = document.createElement("button");
  toggleBtn.className = "nst-tune-toggle";
  toggleBtn.type = "button";
  toggleBtn.textContent = "Chỉnh";
  toggleBtn.title = "Bảng chỉnh (phím `)";

  const panel = document.createElement("div");
  panel.className = "nst-tune";
  const msg = document.createElement("div");
  msg.className = "msg";
  let msgTimer = 0;
  const say = (text: string): void => {
    msg.textContent = text;
    window.clearTimeout(msgTimer);
    msgTimer = window.setTimeout(() => (msg.textContent = ""), 3500);
  };

  const tools = buildTools(game, say);
  panel.appendChild(tools.root);

  // ---- Phần số liệu
  const dataHead = document.createElement("h2");
  dataHead.textContent = "Số liệu (src/data)";
  const note = document.createElement("div");
  note.className = "hint";
  note.textContent = "Đòn và hằng số chiến đấu đổi ngay. Chỉ số hero, quái áp dụng cho thực thể sinh sau, bấm Chơi lại để thấy.";
  const io = document.createElement("div");
  io.className = "btns";
  const search = document.createElement("input");
  search.type = "text";
  search.placeholder = "Lọc, ví dụ atk1 hoặc hitstop";
  const fieldsHost = document.createElement("div");
  panel.append(dataHead, note, io, msg, search, fieldsHost);

  let fields: FieldsView | null = null;
  const rebuild = (): void => {
    fillMissing(original, tables);
    fieldsHost.textContent = "";
    fields = buildFields(tables, original, () => {});
    fieldsHost.appendChild(fields.root);
    if (search.value) fields.filter(search.value);
  };
  search.addEventListener("input", () => fields?.filter(search.value));
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "Escape") search.blur();
  });

  const button = (text: string, onClick: () => void, cls = ""): void => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    if (cls) b.className = cls;
    b.addEventListener("click", () => {
      onClick();
      b.blur();
    });
    io.appendChild(b);
  };

  button("Xuất JSON", () => {
    const text = JSON.stringify(tables, null, 2);
    const copied = navigator.clipboard?.writeText(text).then(
      () => true,
      () => false,
    );
    const blob = new Blob([text], { type: "application/json" });
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    a.href = URL.createObjectURL(blob);
    a.download = `nst-tuning-${stamp}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    void (copied ?? Promise.resolve(false)).then((ok) => say(ok ? "Đã chép vào clipboard và tải file" : "Đã tải file (không chép được clipboard)"));
  }, "main");

  const applyJson = (text: string): void => {
    try {
      const data: unknown = JSON.parse(text);
      if (!isObj(data)) throw new Error("không phải object");
      let n = 0;
      for (const key of Object.keys(data)) {
        if (!(key in tables)) continue;
        deepAssign(tables[key], data[key]);
        n++;
      }
      rebuild();
      say(n ? `Đã nhập ${n} bảng` : "Không có bảng nào khớp tên");
    } catch (err) {
      say(`JSON lỗi: ${String(err)}`);
    }
  };
  const fileIn = document.createElement("input");
  fileIn.type = "file";
  fileIn.accept = ".json,application/json";
  fileIn.addEventListener("change", () => {
    const f = fileIn.files?.[0];
    if (f) void f.text().then(applyJson);
    fileIn.value = "";
  });
  button("Nhập file", () => fileIn.click());
  button("Dán JSON", () => {
    const text = window.prompt("Dán JSON đã xuất:");
    if (text) applyJson(text);
  });
  button("Đặt lại mặc định", () => {
    for (const key of Object.keys(original)) deepAssign(tables[key], original[key]);
    rebuild();
    say("Đã trả về số gốc lúc mở game");
  });

  // ---- Ẩn hiện
  let open = false;
  let refreshTimer = 0;
  const setOpen = (on: boolean): void => {
    open = on;
    panel.classList.toggle("on", on);
    toggleBtn.classList.toggle("on", on);
    window.clearInterval(refreshTimer);
    if (on) {
      if (!fields) rebuild();
      tools.refresh();
      refreshTimer = window.setInterval(() => tools.refresh(), 500);
    } else if (panel.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  };
  toggleBtn.addEventListener("click", () => {
    setOpen(!open);
    toggleBtn.blur();
  });
  const onKey = (e: KeyboardEvent): void => {
    if ((e.code !== "Backquote" && e.key !== "`") || e.repeat || isTyping(e.target)) return;
    e.preventDefault();
    setOpen(!open);
  };
  window.addEventListener("keydown", onKey);
  // Chạm, cuộn trong bảng không lọt xuống game.
  const stop = (e: Event): void => e.stopPropagation();
  panel.addEventListener("pointerdown", stop);
  panel.addEventListener("wheel", stop, { passive: true });

  document.body.append(panel, toggleBtn);
  // ?tune mở sẵn bảng (tiện chụp ảnh, thử trên điện thoại).
  // ?tune=atk1 mở sẵn và lọc luôn.
  const tuneParam = new URLSearchParams(location.search).get("tune");
  if (tuneParam !== null) {
    setOpen(true);
    if (tuneParam) {
      search.value = tuneParam;
      search.dispatchEvent(new Event("input"));
    }
  }

  return () => {
    window.removeEventListener("keydown", onKey);
    window.clearInterval(refreshTimer);
    window.clearTimeout(msgTimer);
    tools.dispose();
    panel.remove();
    toggleBtn.remove();
  };
}

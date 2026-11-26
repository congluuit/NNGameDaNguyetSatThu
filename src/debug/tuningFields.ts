/**
 * Dựng giao diện chỉnh số tự động bằng cách duyệt object dữ liệu (src/data). Không phụ thuộc
 * tên trường cụ thể: số thành thanh trượt kèm ô nhập, boolean thành ô chọn, chuỗi chỉ hiển thị.
 * Sửa là ghi thẳng vào object gốc, sim đọc lại mỗi tick.
 */

export type Json = number | string | boolean | null | Json[] | { [k: string]: Json };
type Obj = Record<string, unknown>;

export function isObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null;
}

/** Bản chụp sâu dạng JSON (bỏ hàm). */
export function snapshot<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Ghi đè sâu các giá trị của src lên target (giữ nguyên object gốc vì sim đang tham chiếu). */
export function deepAssign(target: unknown, src: unknown): void {
  if (!isObj(target) || !isObj(src)) return;
  if (Array.isArray(target) && Array.isArray(src)) {
    for (let i = 0; i < src.length; i++) {
      if (isObj(target[i]) && isObj(src[i])) deepAssign(target[i], src[i]);
      else target[i] = snapshot(src[i]);
    }
    target.length = src.length;
    return;
  }
  for (const key of Object.keys(src)) {
    const s = src[key];
    const t = target[key];
    if (isObj(t) && isObj(s) && Array.isArray(t) === Array.isArray(s)) deepAssign(t, s);
    else target[key] = snapshot(s);
  }
}

/** Bổ sung vào bản chụp những khóa có trong cur mà bản chụp chưa có (dữ liệu điền muộn). */
export function fillMissing(snap: unknown, cur: unknown): void {
  if (!isObj(snap) || !isObj(cur)) return;
  for (const key of Object.keys(cur)) {
    if (!(key in snap)) snap[key] = snapshot(cur[key]);
    else fillMissing(snap[key], cur[key]);
  }
}

interface RangeSpec {
  min: number;
  max: number;
  step: number;
}

function niceMax(v: number): number {
  const a = Math.abs(v);
  if (a === 0) return 1;
  const raw = a * 3;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  return Math.ceil(raw / p) * p;
}

function rangeFor(key: string, v: number): RangeSpec {
  if (key === "weight") return { min: 0, max: 2, step: 1 };
  const int = Number.isInteger(v);
  const max = Math.max(int && Math.abs(v) >= 2 ? 10 : 1, niceMax(v));
  const min = v < 0 ? -max : 0;
  let step: number;
  if (int && Math.abs(v) >= 2) step = 1;
  else if (max <= 1) step = 0.005;
  else if (max <= 10) step = 0.01;
  else step = 0.1;
  return { min, max, step };
}

function fmt(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10000) / 10000);
}

export interface FieldsView {
  root: HTMLElement;
  /** Lọc dòng theo chuỗi (khớp đường dẫn), mở nhóm có dòng khớp. */
  filter(text: string): void;
}

/**
 * Dựng cây chỉnh cho các bảng dữ liệu. original dùng để tô màu dòng đã đổi.
 * onEdit gọi sau mỗi lần ghi (để báo trạng thái).
 */
export function buildFields(tables: Record<string, unknown>, original: Record<string, unknown>, onEdit: () => void): FieldsView {
  const root = document.createElement("div");
  const rows: Array<{ el: HTMLElement; path: string }> = [];
  const groups: HTMLDetailsElement[] = [];

  const addValue = (parent: HTMLElement, obj: Obj, key: string, path: string, orig: unknown): void => {
    const v = obj[key];
    if (typeof v === "function" || v === undefined) return;
    if (isObj(v)) {
      const d = document.createElement("details");
      const label = Array.isArray(v) ? `${key} [${v.length}]` : key;
      d.innerHTML = `<summary></summary>`;
      (d.firstChild as HTMLElement).textContent = label;
      parent.appendChild(d);
      groups.push(d);
      for (const k of Object.keys(v)) addValue(d, v as Obj, k, `${path}.${k}`, isObj(orig) ? orig[k] : undefined);
      return;
    }
    const row = document.createElement("div");
    row.className = "row";
    row.title = path;
    const lab = document.createElement("label");
    lab.textContent = key;
    row.appendChild(lab);
    rows.push({ el: row, path: path.toLowerCase() });
    parent.appendChild(row);

    if (typeof v === "number") {
      const spec = rangeFor(key, v);
      const range = document.createElement("input");
      range.type = "range";
      const num = document.createElement("input");
      num.type = "number";
      const sync = (val: number, from: "range" | "num" | "init"): void => {
        if (val > Number(range.max)) range.max = String(niceMax(val));
        if (val < Number(range.min)) range.min = String(-niceMax(val));
        if (from !== "range") range.value = String(val);
        if (from !== "num") num.value = fmt(val);
        row.classList.toggle("changed", typeof orig === "number" && Math.abs(orig - val) > 1e-9);
      };
      range.min = String(spec.min);
      range.max = String(spec.max);
      range.step = String(spec.step);
      num.step = String(spec.step);
      sync(v, "init");
      range.addEventListener("input", () => {
        const val = Number(range.value);
        obj[key] = val;
        sync(val, "range");
        onEdit();
      });
      // Thả chuột thì trả focus, để WASD lại điều khiển nhân vật.
      range.addEventListener("pointerup", () => range.blur());
      num.addEventListener("change", () => {
        const val = Number(num.value);
        if (!Number.isFinite(val)) return;
        obj[key] = val;
        sync(val, "num");
        onEdit();
      });
      num.addEventListener("keydown", (e) => {
        if (e.key === "Enter") num.blur();
      });
      row.append(range, num);
    } else if (typeof v === "boolean") {
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = v;
      box.addEventListener("change", () => {
        obj[key] = box.checked;
        row.classList.toggle("changed", orig !== box.checked);
        box.blur();
        onEdit();
      });
      row.appendChild(box);
    } else {
      const s = document.createElement("span");
      s.className = "str";
      s.textContent = String(v);
      row.appendChild(s);
    }
  };

  for (const name of Object.keys(tables)) {
    const table = tables[name];
    if (!isObj(table)) continue;
    const d = document.createElement("details");
    d.className = "table";
    const keys = Object.keys(table);
    d.innerHTML = `<summary></summary>`;
    (d.firstChild as HTMLElement).textContent = keys.length ? name : `${name} (trống)`;
    root.appendChild(d);
    groups.push(d);
    for (const k of keys) addValue(d, table, k, `${name}.${k}`, isObj(original[name]) ? (original[name] as Obj)[k] : undefined);
  }

  return {
    root,
    filter(text: string): void {
      const q = text.trim().toLowerCase();
      for (const r of rows) r.el.classList.toggle("hidden", q !== "" && !r.path.includes(q));
      // Nhóm: ẩn nếu không còn dòng nào hiện, mở nếu đang lọc. Duyệt từ trong ra ngoài.
      for (let i = groups.length - 1; i >= 0; i--) {
        const g = groups[i]!;
        if (q === "") {
          g.classList.remove("hidden");
          continue;
        }
        const visible = g.querySelector(":scope > .row:not(.hidden), :scope > details:not(.hidden)") !== null;
        g.classList.toggle("hidden", !visible);
        g.open = visible;
      }
    },
  };
}

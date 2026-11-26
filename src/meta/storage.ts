/*
 * Kho lưu của trình duyệt. File duy nhất trong src/meta chạm API trình duyệt.
 * Thứ tự: IndexedDB (một object store, một khóa), không mở được thì localStorage, không nữa thì bộ nhớ.
 * Mỗi lần ghi còn chép thêm một bản vào localStorage (nếu có) để dự phòng khi IndexedDB đọc lỗi,
 * tránh cảnh đọc hỏng một lần rồi tạo file mới đè mất file cũ.
 * Không ném lỗi ra ngoài: đọc lỗi trả null, ghi lỗi chỉ cảnh báo.
 */
import type { SaveStorage } from "./types";

const DB_NAME = "nanosatthu";
const STORE = "save";
const KEY = "main";
const LS_KEY = "nanosatthu.save";
const OPEN_TIMEOUT_MS = 3000;

function warn(msg: string, err?: unknown): void {
  try {
    console.warn(`[meta] ${msg}`, err);
  } catch {
    // bỏ qua
  }
}

/** localStorage nếu dùng được (có thể bị chặn trong chế độ riêng tư, truy cập là ném lỗi). */
function getLocalStorage(): Storage | null {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    if (!ls) return null;
    const probe = `${LS_KEY}.probe`;
    ls.setItem(probe, "1");
    ls.removeItem(probe);
    return ls;
  } catch {
    return null;
  }
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function openDb(): Promise<IDBDatabase | null> {
  const idb = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  if (!idb) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const finish = (db: IDBDatabase | null): void => {
      if (done) {
        db?.close();
        return;
      }
      done = true;
      resolve(db);
    };
    const timer = setTimeout(() => finish(null), OPEN_TIMEOUT_MS);
    try {
      const r = idb.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
      };
      r.onsuccess = () => {
        clearTimeout(timer);
        finish(r.result);
      };
      r.onerror = () => {
        clearTimeout(timer);
        finish(null);
      };
      r.onblocked = () => {
        clearTimeout(timer);
        finish(null);
      };
    } catch (e) {
      clearTimeout(timer);
      warn("không mở được IndexedDB", e);
      finish(null);
    }
  });
}

async function idbGet(db: IDBDatabase): Promise<string | null> {
  const v = await req(db.transaction(STORE, "readonly").objectStore(STORE).get(KEY));
  return typeof v === "string" ? v : null;
}

function idbTx(db: IDBDatabase, fn: (s: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
    fn(tx.objectStore(STORE));
  });
}

/** Kho lưu của trình duyệt: IndexedDB, không dùng được thì localStorage, không nữa thì bộ nhớ tạm. */
export function browserStorage(): SaveStorage {
  let dbP: Promise<IDBDatabase | null> | null = null;
  const db = (): Promise<IDBDatabase | null> => (dbP ??= openDb().catch(() => null));
  const ls = getLocalStorage();
  let mem: string | null = null;
  let warnedMem = false;

  return {
    async load() {
      try {
        const d = await db();
        if (d) {
          const v = await idbGet(d);
          if (v !== null) return v;
        }
      } catch (e) {
        warn("đọc IndexedDB lỗi, thử localStorage", e);
      }
      try {
        const v = ls?.getItem(LS_KEY);
        if (typeof v === "string") return v;
      } catch (e) {
        warn("đọc localStorage lỗi", e);
      }
      return mem;
    },

    async save(text) {
      mem = text;
      let stored = false;
      try {
        const d = await db();
        if (d) {
          await idbTx(d, (s) => s.put(text, KEY));
          stored = true;
        }
      } catch (e) {
        warn("ghi IndexedDB lỗi", e);
      }
      try {
        ls?.setItem(LS_KEY, text);
        stored ||= !!ls;
      } catch (e) {
        warn("ghi localStorage lỗi", e);
      }
      if (!stored && !warnedMem) {
        warnedMem = true;
        warn("không có kho lưu bền, file lưu chỉ nằm trong bộ nhớ");
      }
    },

    async clear() {
      mem = null;
      try {
        const d = await db();
        if (d) await idbTx(d, (s) => s.delete(KEY));
      } catch (e) {
        warn("xóa IndexedDB lỗi", e);
      }
      try {
        ls?.removeItem(LS_KEY);
      } catch (e) {
        warn("xóa localStorage lỗi", e);
      }
    },
  };
}

// Service worker của Nguyệt Dạ Sát Thủ.
//
// Mỗi bản build, plugin tools/build/swRevisions.mjs điền vào hai dòng có dấu "nst:" bên dưới: mã bản build và bảng
// băm nội dung của từng tệp trong dist. Nhờ vậy:
//   - sw.js đổi nội dung theo từng lần deploy, trình duyệt thấy bản mới và cài service worker mới.
//   - Tệp trong bộ đệm được lưu theo khóa "đường dẫn + mã băm". Tệp nào đổi nội dung (ảnh, model, nhạc, kể cả khi
//     giữ nguyên tên) thì mã băm đổi, khóa cũ không còn khớp nên lấy bản mới từ mạng. Tệp không đổi thì giữ nguyên,
//     không phải tải lại cả game mỗi lần deploy.
//   - Lúc kích hoạt, khóa nào không còn trong bảng băm thì xóa.
// Trang chính (index.html) luôn lấy mạng trước, mất mạng mới dùng bản đã lưu. Tệp nào đã tải là chơi lại được khi
// mất mạng.
//
// Service worker mới KHÔNG tự chiếm quyền: trang (src/pwa/update.ts) chờ lúc an toàn (đang ở trại lửa, không trong
// lượt chơi hay phòng co-op) rồi gửi "skipWaiting", sau đó tải lại trang để chạy code mới.
const BUILD = "dev"; // nst:build
const REVS = {}; // nst:revs

const CACHE = "nst-files";
const REV_PARAM = "__nstrev";
const SCOPE_PATH = new URL(self.registration.scope).pathname;
/** Bộ đệm của bản service worker đầu tiên (không có cơ chế cập nhật). */
const LEGACY_CACHES = ["nst-v1"];

/** Đường dẫn tương đối so với phạm vi service worker, "" là trang gốc. */
function relPath(url) {
  let p = url.pathname;
  if (p.startsWith(SCOPE_PATH)) p = p.slice(SCOPE_PATH.length);
  else if (p.startsWith("/")) p = p.slice(1);
  try {
    p = decodeURIComponent(p);
  } catch {
    // Giữ nguyên nếu đường dẫn mã hóa lỗi.
  }
  return p === "" ? "index.html" : p;
}

function revKey(path, rev) {
  return `${SCOPE_PATH}${path}?${REV_PARAM}=${rev}`;
}

self.addEventListener("install", (event) => {
  // Trang đang chạy bản service worker đầu tiên không biết gửi "skipWaiting", nên bản mới tự chiếm quyền ngay
  // (giống cách cũ). Từ bản này trở đi, trang tự quyết lúc nào nhận bản mới.
  event.waitUntil(
    Promise.all(LEGACY_CACHES.map((k) => caches.has(k))).then((has) => {
      if (has.some(Boolean)) return self.skipWaiting();
      return undefined;
    }),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data && data.type === "skipWaiting") void self.skipWaiting();
  if (data && data.type === "build" && event.source) event.source.postMessage({ type: "build", build: BUILD });
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      // Bỏ các bản tệp không còn thuộc bản build này.
      const cache = await caches.open(CACHE);
      const keys = await cache.keys();
      await Promise.all(
        keys.map((req) => {
          const url = new URL(req.url);
          const rev = url.searchParams.get(REV_PARAM);
          const path = relPath(url);
          if (rev !== null && REVS[path] === rev) return undefined;
          return cache.delete(req);
        }),
      );
      await self.clients.claim();
    })(),
  );
});

/** Tệp có trong bảng băm: lấy bộ đệm theo đúng bản, chưa có thì tải mới từ máy chủ (bỏ qua bộ đệm HTTP). */
async function revisioned(event, req, path, rev) {
  const cache = await caches.open(CACHE);
  const key = revKey(path, rev);
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await fetch(req, { cache: "no-cache" });
  // Ghi bộ đệm song song (không chờ), để tệp lớn như model vẫn tới trang ngay khi đang tải.
  if (res.ok && res.status === 200 && res.type === "basic") {
    event.waitUntil(cache.put(key, res.clone()).catch(() => undefined));
  }
  return res;
}

/** Trang chính: mạng trước, lưu bản mới nhất để chơi khi mất mạng. */
async function navigation(req) {
  const cache = await caches.open(CACHE);
  const rev = REVS["index.html"];
  try {
    const res = await fetch(req, { cache: "no-cache" });
    if (res.ok && rev) await cache.put(revKey("index.html", rev), res.clone()).catch(() => undefined);
    return res;
  } catch (err) {
    const hit = (rev && (await cache.match(revKey("index.html", rev)))) || (await cache.match(req, { ignoreSearch: true }));
    if (hit) return hit;
    throw err;
  }
}

/** Tệp không có trong bảng (bản dev, tệp sinh lúc chạy): mạng trước, mất mạng thì dùng bản đã lưu. */
async function networkFirst(event, req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok && res.status === 200 && res.type === "basic") event.waitUntil(cache.put(req, res.clone()).catch(() => undefined));
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    event.respondWith(navigation(req));
    return;
  }
  const path = relPath(url);
  if (path === "sw.js" || path === "version.json") return;
  const rev = REVS[path];
  if (rev) event.respondWith(revisioned(event, req, path, rev));
  else event.respondWith(networkFirst(event, req));
});

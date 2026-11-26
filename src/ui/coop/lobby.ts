/**
 * Màn Đồng hành (co-op LAN) của trại lửa. Các trạng thái:
 *   home: chơi đơn. Ô tên, hai lựa chọn lớn Tạo phòng và Vào phòng.
 *   host: chủ phòng mời một chỗ. Mã QR lớn, mã chữ chép được, ba bước, ô dán hoặc quét mã trả lời.
 *   join: khách dán hoặc quét mã mời của chủ phòng.
 *   answer: khách đưa mã trả lời (QR và chữ) cho chủ phòng quét, chờ kết nối.
 *   room: đã có phòng. Danh sách thành viên, mời thêm, mời ra (chủ phòng), rời hoặc giải tán có xác nhận.
 * Chỉ gọi ctx.coop (CoopApi), vẽ lại khi coop.onChange hoặc đổi ngôn ngữ. Đóng màn thì hủy lời mời, mã trả lời
 * đang chờ và tắt camera.
 */
import "./lobby.css";
import { mountQr } from "../../net/qr";
import type { GuestAnswer, HostInvite } from "../../net/types";
import { MAX_PLAYERS } from "../../net/types";
import { createScreenFrame, setText } from "../camp/screenFrame";
import type { Toast } from "../camp/toast";
import type { CampScreen, CampScreenDeps } from "../camp/types";
import { onLangChange, t } from "../i18n";
import { memberHtml, viewHtml } from "./lobbyViews";
import type { LobbyView } from "./lobbyViews";
import { canScan, createScanBox } from "./scan";
import { COOP_ICONS, coopErrorText, copyText, esc, isCancelled, looksLikeCode, playerColor } from "./util";

/** Thời gian giữ trạng thái "bấm lần nữa" trước khi tự hủy, ms. */
const ARM_MS = 3500;

export function createCoopScreen(deps: CampScreenDeps, toast: Toast): CampScreen {
  const { ctx } = deps;
  const coop = (): typeof ctx.coop => ctx.coop;
  const f = createScreenFrame(deps.host, "nst-coop", () => deps.requestClose());
  const view$ = document.createElement("div");
  view$.className = "nst-coop-view";
  f.body.appendChild(view$);

  let view: LobbyView = "home";
  /** Tăng mỗi lần đổi trạng thái hoặc đóng màn: kết quả bất đồng bộ của trạng thái cũ bị bỏ. */
  let gen = 0;
  let invite: HostInvite | null = null;
  let answer: GuestAnswer | null = null;
  let busy = false;
  let leaveArm = false;
  let kickArm = -1;
  let armTimer = 0;
  let errText = "";
  const htmlCache = new Map<Element, string>();

  const scan = createScanBox((on) => {
    view$.classList.toggle("scanning", on);
    renderControls();
  });

  const q = <T extends HTMLElement>(role: string): T | null => view$.querySelector<T>(`[data-role="${role}"]`);
  const setHtml = (el: Element, html: string): void => {
    if (htmlCache.get(el) === html) return;
    htmlCache.set(el, html);
    el.innerHTML = html;
  };

  // ---- đổi trạng thái ----
  function setView(v: LobbyView): void {
    scan.stop();
    view = v;
    gen++;
    busy = false;
    errText = "";
    disarm(false);
    htmlCache.clear();
    view$.innerHTML = viewHtml(v);
    view$.dataset.view = v;
    f.root.dataset.view = v;
    const name = q<HTMLInputElement>("name");
    if (name) name.value = coop().name;
    relang();
  }

  /** Bỏ lời mời và mã trả lời chưa dùng. */
  function dropPending(): void {
    invite?.cancel();
    invite = null;
    answer?.cancel();
    answer = null;
  }

  /** Trạng thái nên hiện khi không có luồng mời nào đang chạy. */
  const restingView = (): LobbyView => (coop().state.status === "idle" ? "home" : "room");

  function back(): void {
    if (view === "answer") {
      dropPending();
      setView("join");
      return;
    }
    dropPending();
    setView(view === "host" ? restingView() : "home");
  }

  // ---- chủ phòng: tạo lời mời, nhận mã trả lời ----
  function startInvite(): void {
    dropPending();
    setView("host");
    const my = gen;
    busy = true;
    renderControls();
    coop()
      .createInvite()
      .then((inv) => {
        if (my !== gen) {
          inv.cancel();
          return;
        }
        invite = inv;
        busy = false;
        const qr = q("qr");
        if (qr) mountQr(qr, inv.code);
        const code = q<HTMLTextAreaElement>("code");
        if (code) code.value = inv.code;
        renderAll();
      })
      .catch((err: unknown) => {
        if (my !== gen) return;
        busy = false;
        q("qr")?.classList.add("fail");
        showError(err);
      });
  }

  function acceptAnswer(raw: string): void {
    const inv = invite;
    if (!inv || busy) return;
    const code = raw.trim();
    if (!looksLikeCode(code)) {
      showError(new Error("coop.err.badCode"));
      return;
    }
    const my = gen;
    busy = true;
    errText = "";
    renderControls();
    inv.accept(code).then(
      () => {
        if (invite === inv) invite = null;
        if (my !== gen) return;
        toast.show(t("coop.added"));
        setView("room");
      },
      (err: unknown) => {
        if (my !== gen) return;
        busy = false;
        showError(err);
      },
    );
  }

  // ---- khách: nạp mã mời, đưa mã trả lời, chờ ----
  function submitInvite(raw: string): void {
    if (busy) return;
    const code = raw.trim();
    if (!looksLikeCode(code)) {
      showError(new Error("coop.err.badCode"));
      return;
    }
    const my = gen;
    busy = true;
    errText = "";
    renderControls();
    coop()
      .join(code)
      .then((ans) => {
        if (my !== gen) {
          ans.cancel();
          return;
        }
        answer = ans;
        setView("answer");
        const mine = gen;
        const qr = q("qr");
        if (qr) mountQr(qr, ans.code);
        const box = q<HTMLTextAreaElement>("code");
        if (box) box.value = ans.code;
        ans.link.then(
          () => {
            if (answer === ans) answer = null;
            if (mine !== gen) return;
            toast.show(t("coop.joinedToast"));
            setView("room");
          },
          (err: unknown) => {
            if (answer === ans) answer = null;
            if (mine !== gen) return;
            q("wait")?.classList.add("off");
            showError(err);
          },
        );
      })
      .catch((err: unknown) => {
        if (my !== gen) return;
        busy = false;
        showError(err);
      });
  }

  // ---- camera ----
  async function toggleScan(): Promise<void> {
    if (scan.active) {
      scan.stop();
      return;
    }
    const cam = q("cam");
    if (!cam) return;
    errText = "";
    renderControls();
    const forView = view;
    try {
      await scan.start(cam, (code) => {
        if (view !== forView) return;
        const input = q<HTMLTextAreaElement>("input");
        if (input) input.value = code;
        if (view === "host") acceptAnswer(code);
        else if (view === "join") submitInvite(code);
      });
    } catch (err) {
      if (view === forView) showError(err);
    }
  }

  // ---- vẽ ----
  function showError(err: unknown): void {
    if (isCancelled(err)) return;
    errText = coopErrorText(err);
    renderControls();
    toast.show(errText, true);
  }

  function relang(): void {
    const st = coop().state;
    const head: Record<LobbyView, [string, string]> = {
      home: ["coop.title", t("coop.homeSub", { n: MAX_PLAYERS })],
      host: ["coop.inviteTitle", t("coop.inviteSub", { n: Math.min(MAX_PLAYERS, Math.max(2, st.members.length + 1)), max: MAX_PLAYERS })],
      join: ["coop.joinTitle", t("coop.joinSub")],
      answer: ["coop.answerTitle", ""],
      room: ["coop.roomTitle", ""],
    };
    setText(f.kicker, t("coop.kicker"));
    setText(f.title, t(head[view][0]));
    setText(f.sub, head[view][1]);
    f.close.setAttribute("aria-label", t("coop.back"));
    view$.querySelectorAll<HTMLElement>("[data-t]").forEach((el) => setText(el, t(el.dataset.t!)));
    view$.querySelectorAll<HTMLInputElement>("[data-ph]").forEach((el) => (el.placeholder = t(el.dataset.ph!)));
    renderAll();
  }

  function renderAll(): void {
    if (view === "room") renderRoom();
    else setHtml(f.headExtra, "");
    renderControls();
  }

  /** Nút bận, nhãn quét, lỗi, nút mời thêm và rời phòng. */
  function renderControls(): void {
    const err = q("err");
    if (err) setText(err, errText);
    const scanBtn = view$.querySelector<HTMLButtonElement>('[data-act="scan"]');
    if (scanBtn) {
      const can = canScan();
      scanBtn.disabled = !can || busy;
      scanBtn.classList.toggle("off", !can || busy);
      scanBtn.title = can ? "" : t("coop.noCamera");
      const label = q("scanLabel");
      if (label) setText(label, t(scan.active ? "coop.scanStop" : "coop.scan"));
    }
    const camHint = q("camHint");
    if (camHint) setText(camHint, t("coop.scanHint"));
    const go = q("goLabel");
    if (go) {
      const waiting = busy || (view === "host" && !invite);
      setText(go, t(busy ? (view === "host" && !invite ? "coop.preparing" : "coop.connecting") : go.dataset.go!));
      const btn = go.closest("button")!;
      btn.disabled = waiting;
      btn.classList.toggle("off", waiting);
      btn.classList.toggle("busy", busy);
    }
    view$.querySelector('[data-act="copy"]')?.classList.toggle("off", view === "host" && !invite);
    if (view === "room") renderRoomButtons();
  }

  function renderRoom(): void {
    const st = coop().state;
    setHtml(f.headExtra, `<span class="nst-coop-count">${COOP_ICONS.coop}<b>${esc(t("coop.roomCount", { n: st.members.length, max: MAX_PLAYERS }))}</b></span>`);
    const isHost = st.role === "host";
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const slot = view$.querySelector<HTMLElement>(`[data-slot="${i}"]`);
      if (!slot) continue;
      const m = st.members[i];
      slot.classList.toggle("empty", !m);
      slot.classList.toggle("local", !!m?.local);
      if (!m) {
        setHtml(slot, `<span class="nst-coop-seal">${COOP_ICONS.plus}</span><span class="nst-coop-mname">${esc(t("coop.empty"))}</span>`);
        slot.style.removeProperty("--pc");
        continue;
      }
      slot.style.setProperty("--pc", playerColor(m.playerId));
      setHtml(slot, memberHtml(m, isHost, kickArm));
      const ping = slot.querySelector<HTMLElement>(".nst-coop-ping");
      if (ping) {
        setText(ping, m.local ? "" : m.pingMs < 0 ? t("coop.pingNone") : t("coop.ping", { n: Math.round(m.pingMs) }));
        ping.classList.toggle("slow", m.pingMs > 120);
      }
    }
    const hint = q("hint");
    if (hint) {
      const key = st.status === "starting" ? "coop.statusStarting" : st.status === "inRun" ? "coop.statusInRun" : isHost ? "coop.hintHost" : "coop.hintClient";
      setText(hint, t(key));
    }
  }

  function renderRoomButtons(): void {
    const st = coop().state;
    const isHost = st.role === "host";
    const more = view$.querySelector<HTMLButtonElement>('[data-act="more"]');
    if (more) {
      const full = st.members.length >= MAX_PLAYERS;
      more.hidden = !isHost;
      const off = full || st.status !== "lobby";
      more.disabled = off;
      more.classList.toggle("off", off);
      const label = q("moreLabel");
      if (label) setText(label, t(full ? "coop.full" : "coop.inviteMore"));
    }
    const leave = view$.querySelector<HTMLButtonElement>('[data-act="leave"]');
    if (leave) {
      leave.classList.toggle("armed", leaveArm);
      const label = q("leaveLabel");
      if (label) setText(label, t(isHost ? (leaveArm ? "coop.disbandArm" : "coop.disband") : leaveArm ? "coop.leaveArm" : "coop.leave"));
    }
  }

  function disarm(redraw = true): void {
    window.clearTimeout(armTimer);
    leaveArm = false;
    kickArm = -1;
    if (redraw && view === "room") renderAll();
  }

  function armLater(): void {
    window.clearTimeout(armTimer);
    armTimer = window.setTimeout(() => disarm(), ARM_MS);
    renderAll();
  }

  // ---- thao tác ----
  view$.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const kickBtn = el.closest<HTMLElement>("[data-kick]");
    if (kickBtn) {
      const id = Number(kickBtn.dataset.kick);
      if (kickArm !== id) {
        leaveArm = false;
        kickArm = id;
        armLater();
      } else {
        disarm();
        coop().kick(id);
      }
      return;
    }
    const btn = el.closest<HTMLButtonElement>("[data-act]");
    if (!btn || btn.disabled) return;
    const input = q<HTMLTextAreaElement>("input");
    switch (btn.dataset.act) {
      case "create":
        startInvite();
        break;
      case "join":
        dropPending();
        setView("join");
        break;
      case "more":
        startInvite();
        break;
      case "back":
        back();
        break;
      case "scan":
        void toggleScan();
        break;
      case "accept":
        acceptAnswer(input?.value ?? "");
        break;
      case "joinGo":
        submitInvite(input?.value ?? "");
        break;
      case "copy": {
        const box = q<HTMLTextAreaElement>("code");
        if (!box?.value) return;
        void copyText(box.value, box).then((ok) => toast.show(t(ok ? "coop.copied" : "coop.copyFail"), !ok));
        break;
      }
      case "leave":
        if (!leaveArm) {
          kickArm = -1;
          leaveArm = true;
          armLater();
        } else {
          disarm(false);
          dropPending();
          coop().leave();
          setView("home");
        }
        break;
    }
    btn.blur();
  });
  view$.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.role === "name") coop().setName(el.value.trim());
    else if (el.dataset.role === "input" && errText) {
      errText = "";
      renderControls();
    }
  });
  // Ô chữ: gõ không lọt xuống game (phím di chuyển, chiêu). Escape vẫn đóng màn. Enter là xác nhận.
  view$.addEventListener("keydown", (e) => {
    const el = e.target as HTMLElement;
    if (!el.matches("input, textarea") || e.code === "Escape") return;
    e.stopPropagation();
    if ((e.code === "Enter" || e.code === "NumpadEnter") && el.dataset.role !== "code") {
      e.preventDefault();
      if (el.dataset.role === "name") (el as HTMLInputElement).blur();
      else if (view === "host") acceptAnswer((el as HTMLTextAreaElement).value);
      else if (view === "join") submitInvite((el as HTMLTextAreaElement).value);
    }
  });
  // Ô mã chỉ đọc: chạm là chọn hết để chép tay.
  view$.addEventListener("focusin", (e) => {
    const el = e.target as HTMLTextAreaElement;
    if (el.dataset.role === "code") el.select();
  });

  /** Phòng đổi (người vào, ra, ping, bị mời ra): vẽ lại, tự về đúng trạng thái. */
  function onCoopChange(): void {
    if (!f.isOpen()) return;
    const st = coop().state;
    if (view === "room" && st.status === "idle") {
      setView("home");
      return;
    }
    if (view === "home" && st.status !== "idle") {
      setView("room");
      return;
    }
    if (view === "host") relang();
    else renderAll();
  }

  let offCoop = coop().onChange(onCoopChange);
  let boundCoop = coop();
  const offLang = onLangChange(() => {
    if (f.isOpen()) relang();
  });

  return {
    open(): void {
      // ctx.coop có thể được game thay (chơi đơn sang thật): đăng ký lại cho đúng.
      if (boundCoop !== coop()) {
        offCoop();
        boundCoop = coop();
        offCoop = coop().onChange(onCoopChange);
      }
      setView(restingView());
      f.setOpen(true);
    },
    close(): void {
      scan.stop();
      dropPending();
      gen++;
      disarm(false);
      f.setOpen(false);
      view$.innerHTML = "";
      htmlCache.clear();
    },
    isOpen: () => f.isOpen(),
    dispose(): void {
      scan.stop();
      dropPending();
      offCoop();
      offLang();
      window.clearTimeout(armTimer);
      f.root.remove();
    },
  };
}

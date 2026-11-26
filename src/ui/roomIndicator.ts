import type { RoomKind } from "../data/stages";
import { t } from "./i18n";
import { ROOM_MARKS } from "./icons";

/**
 * Viên thuốc góc trên phải: "Phòng 3 / 10" kèm chấm cho số đợt còn lại trong phòng.
 * Phòng tinh anh viền vàng hổ phách có dấu hai lưỡi, phòng boss viền đỏ có dấu trăng máu.
 * Chỉ ghi DOM khi giá trị đổi.
 */
export class RoomIndicator {
  readonly root: HTMLDivElement;
  private readonly mark: HTMLElement;
  private readonly text: HTMLElement;
  private readonly dots: HTMLElement;
  private key = "";
  private dotKey = "";
  private kind: RoomKind | "" = "";
  private shown = false;

  constructor(parent: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "nst-room";
    this.root.innerHTML = `<span class="nst-room-mark"></span><span class="nst-room-text"></span><span class="nst-room-dots"></span>`;
    parent.appendChild(this.root);
    this.mark = this.root.querySelector(".nst-room-mark") as HTMLElement;
    this.text = this.root.querySelector(".nst-room-text") as HTMLElement;
    this.dots = this.root.querySelector(".nst-room-dots") as HTMLElement;
  }

  setVisible(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    this.root.classList.toggle("on", on);
  }

  /** index tính từ 0. */
  setRoom(index: number, total: number, kind: RoomKind): void {
    const key = `${index}/${total}`;
    if (key !== this.key) {
      this.key = key;
      this.text.innerHTML = t("run.room", { n: index + 1, total });
    }
    if (kind !== this.kind) {
      this.kind = kind;
      this.root.classList.toggle("elite", kind === "elite");
      this.root.classList.toggle("boss", kind === "boss");
      this.mark.innerHTML = ROOM_MARKS[kind] ?? "";
    }
  }

  /** Đổi ngôn ngữ: lần setRoom kế sẽ viết lại chữ. */
  relang(): void {
    this.key = "";
  }

  /** remaining: số đợt chưa dọn (kể cả đợt đang đánh), total: số đợt của phòng. */
  setWaves(remaining: number, total: number): void {
    const t = Math.max(0, Math.min(8, total));
    const r = Math.max(0, Math.min(t, remaining));
    const key = `${r}/${t}`;
    if (key === this.dotKey) return;
    this.dotKey = key;
    // Đợt đã dọn tắt ở bên trái, đợt còn lại sáng ở bên phải.
    let html = "";
    for (let i = 0; i < t; i++) html += i < t - r ? "<i></i>" : `<i class="on"></i>`;
    this.dots.innerHTML = html;
    this.dots.style.display = t > 1 ? "" : "none";
  }

  /** Nháy nhẹ khi đổi phòng. */
  pulse(): void {
    this.root.classList.remove("pulse");
    void this.root.offsetWidth;
    this.root.classList.add("pulse");
  }
}

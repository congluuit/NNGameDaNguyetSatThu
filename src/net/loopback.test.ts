import { describe, expect, it } from "vitest";
import { createLoopbackPair } from "./signal";

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

describe("createLoopbackPair", () => {
  it("giao tin bất đồng bộ, đúng thứ tự, cả hai chiều", async () => {
    const [a, b] = createLoopbackPair();
    const gotB: string[] = [];
    const gotA: string[] = [];
    b.onMessage((m) => gotB.push(m));
    a.onMessage((m) => gotA.push(m));
    for (let i = 0; i < 50; i++) a.send(`a${i}`);
    b.send("b0");
    b.send("b1");
    expect(gotB).toEqual([]);
    expect(a.bufferedAmount).toBeGreaterThan(0);
    await tick();
    expect(gotB).toEqual(Array.from({ length: 50 }, (_, i) => `a${i}`));
    expect(gotA).toEqual(["b0", "b1"]);
    expect(a.bufferedAmount).toBe(0);
  });

  it("hủy đăng ký nghe tin", async () => {
    const [a, b] = createLoopbackPair();
    const got: string[] = [];
    const off = b.onMessage((m) => got.push(m));
    a.send("x");
    await tick();
    off();
    a.send("y");
    await tick();
    expect(got).toEqual(["x"]);
  });

  it("đóng một đầu thì cả hai báo đóng đúng một lần, tin gửi trước vẫn tới", async () => {
    const [a, b] = createLoopbackPair();
    let closedA = 0;
    let closedB = 0;
    const got: string[] = [];
    a.onClose(() => closedA++);
    b.onClose(() => closedB++);
    b.onMessage((m) => got.push(m));
    a.send("last");
    a.close();
    expect(a.open).toBe(false);
    expect(b.open).toBe(false);
    a.send("after");
    b.send("after");
    b.close();
    a.close();
    await tick();
    expect(got).toEqual(["last"]);
    expect(closedA).toBe(1);
    expect(closedB).toBe(1);
  });

  it("đăng ký onClose sau khi đã đóng vẫn được báo", async () => {
    const [a, b] = createLoopbackPair();
    b.close();
    await tick();
    let late = 0;
    a.onClose(() => late++);
    await tick();
    expect(late).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import { circleIntersectsRect } from "./geometry";

const rect = { left: 100, top: 100, right: 200, bottom: 120 };

describe("circleIntersectsRect", () => {
  it("円の中心が矩形の中にあれば重なる", () => {
    expect(circleIntersectsRect({ x: 150, y: 110, radius: 1 }, rect)).toBe(true);
  });

  it("矩形の辺に届いていれば重なる", () => {
    expect(circleIntersectsRect({ x: 150, y: 90, radius: 10 }, rect)).toBe(true);
  });

  it("辺に届かなければ重ならない", () => {
    expect(circleIntersectsRect({ x: 150, y: 90, radius: 9 }, rect)).toBe(false);
  });

  it("角の近くでは、外接する正方形に入っていても重ならない", () => {
    // 角 (100, 100) までの距離は約 11.3。半径 10 では届かない
    expect(circleIntersectsRect({ x: 92, y: 92, radius: 10 }, rect)).toBe(false);
    expect(circleIntersectsRect({ x: 92, y: 92, radius: 12 }, rect)).toBe(true);
  });
});

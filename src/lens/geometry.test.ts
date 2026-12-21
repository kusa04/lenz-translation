import { describe, expect, it } from "vitest";
import { boundsOf, circleIntersectsRect, mergeLineRects } from "./geometry";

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

describe("mergeLineRects", () => {
  it("同じ行に並ぶ矩形を 1 本にまとめ、上から順に返す", () => {
    const lines = mergeLineRects([
      { left: 0, top: 30, right: 80, bottom: 46 },
      // リンクなどで 1 行が 2 つに分かれ、上端が少しずれている
      { left: 120, top: 9, right: 300, bottom: 27 },
      { left: 40, top: 10, right: 120, bottom: 26 },
    ]);
    expect(lines).toEqual([
      { left: 40, top: 9, right: 300, bottom: 27 },
      { left: 0, top: 30, right: 80, bottom: 46 },
    ]);
  });

  it("幅や高さの無い矩形は捨てる", () => {
    expect(mergeLineRects([{ left: 10, top: 10, right: 10, bottom: 26 }])).toEqual([]);
  });
});

describe("boundsOf", () => {
  it("全体を囲む矩形を返す。空なら null", () => {
    expect(boundsOf([])).toBeNull();
    expect(
      boundsOf([
        { left: 40, top: 10, right: 300, bottom: 26 },
        { left: 0, top: 30, right: 80, bottom: 46 },
      ]),
    ).toEqual({ left: 0, top: 10, right: 300, bottom: 46 });
  });
});

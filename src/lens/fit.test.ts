import { describe, expect, it } from "vitest";
import { initialScale, MIN_SCALE, overflows, placeText, shrinkScale } from "./fit";

const box = { left: 100, right: 500, align: "start" as const };

describe("placeText", () => {
  it("行の途中から始まる 1 行の文は、字下げで始まりを合わせる", () => {
    const placed = placeText({
      lines: [{ left: 220, top: 104, right: 400, bottom: 120 }],
      box,
      lineHeight: 24,
      tail: false,
    });
    expect(placed).toMatchObject({
      left: 100,
      width: 400,
      indent: 120,
      pitch: 24,
      // 文字の矩形(高さ 16)を、行送り 24 の行の中央に合わせる
      top: 100,
      capacity: 180,
      limitRight: 400,
    });
  });

  it("複数行の文は、行の間隔を行送りにし、元の行と同じ形に流す", () => {
    const placed = placeText({
      lines: [
        { left: 300, top: 100, right: 490, bottom: 116 },
        { left: 100, top: 124, right: 495, bottom: 140 },
        { left: 100, top: 148, right: 260, bottom: 164 },
      ],
      box,
      lineHeight: null,
      tail: false,
    });
    expect(placed).toMatchObject({ left: 100, width: 400, indent: 200, pitch: 24, lastTop: 148 });
    // 1 行目の残り 200 + 2 行目 400 + 最終行は原文の終わりまで 160
    expect(placed?.capacity).toBe(760);
  });

  it("ブロックの最後の文は、最終行を右端まで使える", () => {
    const placed = placeText({
      lines: [{ left: 100, top: 100, right: 200, bottom: 116 }],
      box,
      lineHeight: 24,
      tail: true,
    });
    expect(placed).toMatchObject({ capacity: 400, limitRight: 500 });
  });

  it("中央揃えは字下げせず、ブロックの幅に同じ揃えで置く", () => {
    const placed = placeText({
      lines: [{ left: 250, top: 100, right: 350, bottom: 116 }],
      box: { ...box, align: "center" },
      lineHeight: 24,
      tail: true,
    });
    expect(placed).toMatchObject({ left: 100, width: 400, indent: 0, align: "center" });
  });

  it("行が無ければ null", () => {
    expect(placeText({ lines: [], box, lineHeight: 24, tail: false })).toBeNull();
  });
});

describe("倍率", () => {
  it("収まるなら等倍、長ければ縮め、下限で止める", () => {
    expect(initialScale(100, 200)).toBe(1);
    expect(initialScale(200, 180)).toBeCloseTo(0.837);
    expect(initialScale(1000, 100)).toBe(MIN_SCALE);
  });

  it("縮め直しは下限まで。下限に着いたら null", () => {
    expect(shrinkScale(1)).toBeCloseTo(0.92);
    expect(shrinkScale(0.72)).toBe(MIN_SCALE);
    expect(shrinkScale(MIN_SCALE)).toBeNull();
  });
});

describe("overflows", () => {
  const placed = placeText({
    lines: [{ left: 220, top: 104, right: 400, bottom: 120 }],
    box,
    lineHeight: 24,
    tail: false,
  });
  if (!placed) throw new Error("placeText が null を返した");

  it("原文の終わりより手前で終われば収まっている", () => {
    expect(overflows(placed, { top: 104, right: 380 })).toBe(false);
  });

  it("同じ行で右へ越えたら、はみ出し", () => {
    expect(overflows(placed, { top: 104, right: 420 })).toBe(true);
  });

  it("行が増えたら、はみ出し", () => {
    expect(overflows(placed, { top: 128, right: 150 })).toBe(true);
  });
});

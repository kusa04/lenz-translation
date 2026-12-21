import type { Rect } from "./geometry";

/** 文が入っているブロックの、内容の左右の端と行揃え。 */
export interface BlockBox {
  left: number;
  right: number;
  align: "start" | "center" | "end";
}

export interface FitInput {
  /** 原文の行ごとの矩形。上から順 */
  lines: readonly Rect[];
  box: BlockBox;
  /** 計算済みの line-height(px)。`normal` なら null */
  lineHeight: number | null;
  /** ブロックの最後の文か。最後なら、最終行は右端まで使ってよい */
  tail: boolean;
}

/** 訳文を置く箱。原文の行に重なるよう、同じ行送りで流し込む。 */
export interface TextBox {
  left: number;
  top: number;
  width: number;
  /** 1 行目の字下げ。原文が行の途中から始まる分 */
  indent: number;
  /** 行送り(px) */
  pitch: number;
  align: BlockBox["align"];
  /** 原文が占めていた場所に、等倍で入る文字の幅の合計 */
  capacity: number;
  /** 最終行で訳文が越えてはいけない右端 */
  limitRight: number;
  /** 原文の最終行の上端 */
  lastTop: number;
}

/** 文字をこれより小さくはしない。収まらなければ、はみ出して折り返す。 */
export const MIN_SCALE = 0.7;

/** 折り返すと行末に余りが出るので、幅の見積もりに持たせる余裕。 */
const WRAP_SLACK = 0.93;

/** 原文の矩形から、訳文を置く箱を決める。`lines` が空なら null。 */
export function placeText({ lines, box, lineHeight, tail }: FitInput): TextBox | null {
  const first = lines[0];
  const last = lines[lines.length - 1];
  if (!first || !last) return null;

  const count = lines.length;
  const firstHeight = first.bottom - first.top;
  // 行送りは、複数行なら行の間隔から、1 行なら line-height から取る
  const measured = count > 1 ? (last.top - first.top) / (count - 1) : (lineHeight ?? firstHeight);
  const pitch = Math.max(measured, firstHeight * 0.8);
  // 文字の矩形は行の箱より低いので、その差の半分だけ上にずらして行を合わせる
  const top = first.top - (pitch - firstHeight) / 2;

  const lineLeft = Math.min(...lines.map((line) => line.left));
  const right = Math.max(box.right, ...lines.map((line) => line.right));

  if (box.align !== "start") {
    // 中央揃え・右揃えは字下げで再現できないので、ブロックの幅いっぱいに同じ揃えで置く
    const left = Math.min(box.left, lineLeft);
    return {
      left,
      top,
      width: right - left,
      indent: 0,
      pitch,
      align: box.align,
      capacity: count * (right - left),
      limitRight: right,
      lastTop: last.top,
    };
  }

  // 2 行目以降は行頭から始まるので、その左端が折り返しの位置になる
  const left = count > 1 ? lineLeft : Math.min(box.left, first.left);
  const width = right - left;
  const limitRight = tail ? right : last.right;
  const capacity =
    count === 1
      ? limitRight - first.left
      : right - first.left + (count - 2) * width + (limitRight - left);
  return {
    left,
    top,
    width,
    indent: first.left - left,
    pitch,
    align: "start",
    capacity,
    limitRight,
    lastTop: last.top,
  };
}

/** 等倍での訳文の幅から、最初の文字の倍率を見積もる。レイアウトを読まずに決められる。 */
export function initialScale(textWidth: number, capacity: number): number {
  if (textWidth <= 0 || textWidth <= capacity * WRAP_SLACK) return 1;
  return Math.max(MIN_SCALE, (capacity * WRAP_SLACK) / textWidth);
}

/** はみ出していたときの次の倍率。もう小さくできなければ null。 */
export function shrinkScale(scale: number): number | null {
  if (scale <= MIN_SCALE) return null;
  return Math.max(MIN_SCALE, scale * 0.92);
}

/** 流し込んだ訳文の終わりの位置が、原文の占めていた場所を越えているか。 */
export function overflows(box: TextBox, end: { top: number; right: number }): boolean {
  const tolerance = box.pitch * 0.6;
  if (end.top > box.lastTop + tolerance) return true;
  return end.top > box.lastTop - tolerance && end.right > box.limitRight + 1.5;
}

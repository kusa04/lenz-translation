/** レンズ(円)。座標はビューポート基準の CSS px。 */
export interface Circle {
  x: number;
  y: number;
  radius: number;
}

/** `Range.getClientRects()` が返す矩形のうち、交差の判定に使う部分。 */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 円と矩形が重なるか。縁が触れるだけでも重なるとみなす。 */
export function circleIntersectsRect(circle: Circle, rect: Rect): boolean {
  // 矩形の中で円の中心にいちばん近い点までの距離を、半径と比べる
  const nearestX = Math.min(Math.max(circle.x, rect.left), rect.right);
  const nearestY = Math.min(Math.max(circle.y, rect.top), rect.bottom);
  const dx = circle.x - nearestX;
  const dy = circle.y - nearestY;
  return dx * dx + dy * dy <= circle.radius * circle.radius;
}

/** 矩形の集まりを囲む最小の矩形。空なら null。 */
export function boundsOf(rects: readonly Rect[]): Rect | null {
  const first = rects[0];
  if (!first) return null;
  const bounds = { ...first };
  for (const rect of rects) {
    bounds.left = Math.min(bounds.left, rect.left);
    bounds.top = Math.min(bounds.top, rect.top);
    bounds.right = Math.max(bounds.right, rect.right);
    bounds.bottom = Math.max(bounds.bottom, rect.bottom);
  }
  return bounds;
}

/**
 * `Range.getClientRects()` の矩形を、行ごとに 1 本へまとめる。
 * 文がリンクや強調をまたぐと 1 行に矩形がいくつも返るので、縦の重なりで同じ行とみなす。
 * 上から順に返す。
 */
export function mergeLineRects(rects: readonly Rect[]): Rect[] {
  const lines: Rect[] = [];
  const visible = rects
    .filter((rect) => rect.right - rect.left > 0.5 && rect.bottom - rect.top > 0.5)
    .sort((a, b) => a.top - b.top || a.left - b.left);
  for (const rect of visible) {
    const middle = (rect.top + rect.bottom) / 2;
    const line = lines.find(
      (candidate) =>
        (middle > candidate.top && middle < candidate.bottom) ||
        ((candidate.top + candidate.bottom) / 2 > rect.top &&
          (candidate.top + candidate.bottom) / 2 < rect.bottom),
    );
    if (line) {
      line.left = Math.min(line.left, rect.left);
      line.top = Math.min(line.top, rect.top);
      line.right = Math.max(line.right, rect.right);
      line.bottom = Math.max(line.bottom, rect.bottom);
    } else {
      lines.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
    }
  }
  return lines.sort((a, b) => a.top - b.top);
}

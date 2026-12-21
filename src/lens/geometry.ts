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

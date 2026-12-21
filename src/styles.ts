// shadow DOM の中だけに効くスタイル。ページの CSS とは互いに届かない。
export const STYLES = `
:host { all: initial; }
* { box-sizing: border-box; }

/* join: 訳文の層。ビューポート全体に敷き、円の内側だけ見せる */
.layer {
  position: absolute;
  inset: 0;
  contain: strict;
  clip-path: circle(0 at 0 0);
}
/* 中身はページ座標で置き、スクロールの分だけ transform で動かす */
.world { position: absolute; left: 0; top: 0; }

/* 原文を隠す板。行ごとに 1 枚 */
.mask { position: absolute; background: var(--bg); }
.pending .mask {
  background: rgb(79 124 255 / 0.2);
  border-radius: 3px;
  animation: pulse 0.7s ease-in-out infinite alternate;
}

.text {
  position: absolute;
  margin: 0;
  white-space: normal;
  overflow-wrap: anywhere;
  animation: appear 0.14s ease-out;
}
/* 縮めても収まらなかった訳文は、下の原文に重なるので地を敷く */
.spill span {
  background: var(--bg);
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}

.ring {
  position: absolute;
  left: 0;
  top: 0;
  border-radius: 50%;
  border: 1.5px solid rgb(79 124 255 / 0.9);
  box-shadow:
    0 0 0 1px rgb(255 255 255 / 0.7),
    inset 0 0 0 1px rgb(255 255 255 / 0.5),
    0 8px 28px rgb(0 0 0 / 0.18);
  will-change: transform;
}

.hud {
  position: absolute;
  right: 16px;
  bottom: 16px;
  min-width: 264px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgb(22 24 29 / 0.94);
  color: #f2f3f5;
  font: 12px/1.4 system-ui, sans-serif;
  box-shadow: 0 8px 30px rgb(0 0 0 / 0.3);
  pointer-events: auto;
  user-select: none;
}
.row { display: flex; align-items: center; gap: 8px; }
.grow { flex: 1; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #f5a524; }
.dot.native { background: #3ecf8e; }
.engine { font-weight: 600; }
.note, .hint, .stat { color: #a0a6b1; font-size: 11px; }
.stat { font-variant-numeric: tabular-nums; }
select, button {
  font: inherit;
  color: inherit;
  background: rgb(255 255 255 / 0.1);
  border: 1px solid rgb(255 255 255 / 0.16);
  border-radius: 6px;
  padding: 2px 6px;
  cursor: pointer;
}
button:hover, select:hover { background: rgb(255 255 255 / 0.18); }
option { color: #111; }
input[type="range"] { flex: 1; min-width: 0; accent-color: #4f7cff; }
[hidden] { display: none; }

@keyframes pulse { from { opacity: 0.45; } to { opacity: 1; } }
@keyframes appear { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .pending .mask, .text { animation: none; }
}
`;

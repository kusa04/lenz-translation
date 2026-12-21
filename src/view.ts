// レンズ本体。円がポインタを追い、掛かった文の訳文を原文の上に重ねる。
//
// 1 フレームの中を「読み取り → 書き込み」の順に分けてある(#frame)。
// 矩形やスタイルの読み取りを先に全部済ませ、そのあとで DOM に書くので、
// 読み書きが交互になって起きる layout thrashing を避けられる。
import { initialScale, overflows, placeText, shrinkScale, type TextBox } from "./lens/fit";
import { guessLanguage, pickTarget, TARGET_LANGUAGES } from "./lens/language";
import { type Segment, SegmentIndex } from "./segments";
import { STYLES } from "./styles";
import { LensTranslator } from "./translator";

const MIN_RADIUS = 40;
const MAX_RADIUS = 480;
/** 円が掛かってから翻訳を頼むまでの間(ms)。通り過ぎただけの文は翻訳しない */
const DWELL_MS = 80;
/** 覚えておく訳文の層の数。越えたら、古いものから外す */
const MAX_OVERLAYS = 120;
/** 収まるまで文字を縮め直す回数の上限 */
const MAX_FIT_TRIES = 4;
/** ページが変わってから索引を作り直すまでの間(ms) */
const REINDEX_MS = 300;

/** 原文の見た目。訳文を同じ字形と色で置くために読む。 */
interface Look {
  family: string;
  size: number;
  weight: string;
  style: string;
  color: string;
  background: string;
  lineHeight: number | null;
}

/** 文 1 つ分の、訳文の層。 */
interface Overlay {
  segment: Segment;
  look: Look;
  masks: HTMLElement;
  text: HTMLElement | null;
  span: HTMLElement | null;
  box: TextBox | null;
  scale: number;
  tries: number;
  firstHit: number;
  lastHit: number;
  requested: boolean;
  result: string | null;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function clampRadius(radius: number): number {
  return Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, radius));
}

function isTransparent(color: string): boolean {
  return color === "transparent" || /[,/]\s*0\)$/.test(color);
}

function isEditable(target: EventTarget | undefined): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

export class Lens {
  enabled = false;

  readonly #translator = new LensTranslator(() => this.#onTranslatorChange());
  #radius = 140;
  #target = "";
  #pointer = { x: 0, y: 0 };
  /** いま .world に効かせているスクロール量。訳文の矩形をページ座標へ戻すのに使う */
  #applied = { x: 0, y: 0 };
  #revision = -1;

  #index: SegmentIndex | null = null;
  #building: SegmentIndex | null = null;
  readonly #hits = new Set<Segment>();
  readonly #overlays = new Map<Segment, Overlay>();
  #arrived: Overlay[] = [];
  #verify: Overlay[] = [];
  #looks = new WeakMap<Element, Look>();
  #backgrounds = new WeakMap<Element, string>();
  #canvas: CanvasRenderingContext2D | null = null;

  #raf = 0;
  #reindexTimer = 0;
  #abort: AbortController | null = null;
  #observers: { disconnect(): void }[] = [];
  #ui: ReturnType<Lens["buildUi"]> | null = null;
  #hudDirty = true;
  #ringRadius = 0;

  toggle(): void {
    if (this.enabled) this.disable();
    else this.enable();
  }

  enable(): void {
    // <body> の無い文書(SVG や XML をそのまま開いたタブ)には、読む文が無い
    if (this.enabled || !document.body) return;
    this.enabled = true;
    this.#abort = new AbortController();
    const { signal } = this.#abort;

    this.#ui = this.buildUi();
    this.#pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    this.#hudDirty = true;
    this.#ringRadius = 0;

    // ポインタを追う。ここでは位置を控えるだけにして、描くのは次のフレームに任せる
    window.addEventListener(
      "pointermove",
      (event) => {
        this.#pointer = { x: event.clientX, y: event.clientY };
        this.#invalidate();
      },
      { passive: true, capture: true, signal },
    );
    // スクロールすると円の下の文が入れ替わる。ページ内のスクロール領域なら矩形も動く
    document.addEventListener(
      "scroll",
      (event) => {
        if (event.target !== document) this.#scheduleReindex();
        this.#invalidate();
      },
      { passive: true, capture: true, signal },
    );
    // Alt を押しながらのホイールで半径を変える(押していなければ普通にスクロールする)
    window.addEventListener(
      "wheel",
      (event) => {
        if (!event.altKey) return;
        event.preventDefault();
        this.#setRadius(this.#radius * Math.exp(-event.deltaY * 0.002));
      },
      { passive: false, capture: true, signal },
    );
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") return this.disable();
        if (isEditable(event.composedPath()[0])) return;
        if (event.key === "[") this.#setRadius(this.#radius - 16);
        if (event.key === "]") this.#setRadius(this.#radius + 16);
      },
      { capture: true, signal },
    );
    window.addEventListener("resize", () => this.#scheduleReindex(), { signal });

    // ページの中身や大きさが変わったら、矩形が古くなるので索引を作り直す。
    // レンズの層は <body> の外に置くので、自分の書き込みには反応しない
    const mutations = new MutationObserver(() => this.#scheduleReindex());
    mutations.observe(document.body, { childList: true, characterData: true, subtree: true });
    let sized = false;
    const sizes = new ResizeObserver(() => {
      // 監視を始めた直後の 1 回は、変化ではないので無視する
      if (sized) this.#scheduleReindex();
      sized = true;
    });
    sizes.observe(document.body);
    this.#observers = [mutations, sizes];

    const source = guessLanguage(
      document.documentElement.lang,
      (document.body.textContent ?? "").slice(0, 4000),
    );
    this.#target ||= pickTarget(source, navigator.language);
    void this.#translator.configure(source, this.#target);

    this.#index = this.#startIndex(true);
    this.#invalidate();
  }

  disable(): void {
    if (!this.enabled) return;
    this.enabled = false;
    this.#abort?.abort();
    this.#abort = null;
    for (const observer of this.#observers) observer.disconnect();
    this.#observers = [];
    cancelAnimationFrame(this.#raf);
    this.#raf = 0;
    clearTimeout(this.#reindexTimer);
    this.#index?.cancel();
    this.#building?.cancel();
    this.#index = null;
    this.#building = null;
    this.#translator.dispose();
    this.#overlays.clear();
    this.#hits.clear();
    this.#arrived = [];
    this.#verify = [];
    this.#ui?.host.remove();
    this.#ui = null;
  }

  // ---- 索引 ----

  #startIndex(initial: boolean): SegmentIndex {
    const index = new SegmentIndex(document.body, this.#translator.source, {
      onProgress: () => {
        this.#hudDirty = true;
        // 最初の索引は、できた分から使う。作り直しのときは、出来上がるまで前のものを使い続ける
        if (initial) this.#invalidate();
      },
      onDone: () => {
        if (!initial) {
          this.#index?.cancel();
          this.#index = index;
          this.#building = null;
          this.#looks = new WeakMap();
          this.#backgrounds = new WeakMap();
          this.#clearOverlays();
        }
        this.#hudDirty = true;
        this.#invalidate();
      },
    });
    index.start();
    return index;
  }

  #scheduleReindex(): void {
    clearTimeout(this.#reindexTimer);
    this.#reindexTimer = window.setTimeout(() => {
      if (!this.enabled) return;
      this.#building?.cancel();
      this.#building = this.#startIndex(false);
    }, REINDEX_MS);
  }

  // ---- フレーム ----

  #invalidate(): void {
    if (this.enabled && !this.#raf) this.#raf = requestAnimationFrame(this.#frame);
  }

  readonly #frame = (now: number): void => {
    this.#raf = 0;
    const ui = this.#ui;
    if (!this.enabled || !ui) return;

    // ---- 読み取り。この区間では DOM に書き込まない ----
    const scroll = { x: window.scrollX, y: window.scrollY };
    const radius = this.#radius;
    const { x, y } = this.#pointer;

    // lens selection: 円と、先に測っておいた矩形の交差。計算だけで済む
    this.#hits.clear();
    this.#index?.query({ x: x + scroll.x, y: y + scroll.y, radius }, this.#hits);

    const looks = new Map<Segment, Look>();
    for (const segment of this.#hits) {
      if (!this.#overlays.has(segment)) looks.set(segment, this.#lookOf(segment.element));
    }
    // 前のフレームで置いた訳文が、原文の場所に収まったかを測る
    const measured = this.#verify.map((overlay) => [overlay, this.#endOf(overlay)] as const);
    this.#verify = [];

    // ---- 書き込み。この区間ではレイアウトを読まない ----
    ui.layer.style.clipPath = `circle(${radius}px at ${x}px ${y}px)`;
    ui.world.style.transform = `translate3d(${-scroll.x}px, ${-scroll.y}px, 0)`;
    this.#applied = scroll;
    ui.ring.style.transform = `translate3d(${x - radius}px, ${y - radius}px, 0)`;
    if (this.#ringRadius !== radius) {
      this.#ringRadius = radius;
      ui.ring.style.width = ui.ring.style.height = `${radius * 2}px`;
    }

    if (this.#revision !== this.#translator.revision) {
      // 言語か翻訳の手段が変わった。いま出ている訳文は古い
      this.#revision = this.#translator.revision;
      this.#clearOverlays();
    }

    let again = false;
    for (const segment of this.#hits) {
      let overlay = this.#overlays.get(segment);
      if (!overlay) {
        const look = looks.get(segment);
        // 訳文を捨てた直後のフレームでは見た目を読めていない。次のフレームで作る
        if (!look) {
          again = true;
          continue;
        }
        overlay = this.#createOverlay(segment, look, now);
      }
      overlay.lastHit = now;
      if (overlay.requested) continue;
      const remembered = this.#translator.peek(segment.text);
      if (remembered !== undefined) {
        overlay.requested = true;
        overlay.result = remembered;
        this.#arrived.push(overlay);
      } else if (now - overlay.firstHit >= DWELL_MS) {
        overlay.requested = true;
        this.#request(overlay);
      } else {
        again = true;
      }
    }

    for (const overlay of this.#arrived) {
      if (this.#overlays.get(overlay.segment) === overlay) this.#render(overlay);
    }
    this.#arrived = [];
    for (const [overlay, end] of measured) this.#refit(overlay, end);
    this.#evict();
    if (this.#hudDirty) this.#paintHud();

    if (again || this.#verify.length > 0) this.#invalidate();
  };

  // ---- 訳文の層 ----

  #lookOf(element: Element): Look {
    let look = this.#looks.get(element);
    if (!look) {
      const computed = getComputedStyle(element);
      const lineHeight = Number.parseFloat(computed.lineHeight);
      look = {
        family: computed.fontFamily,
        size: Number.parseFloat(computed.fontSize) || 16,
        weight: computed.fontWeight,
        style: computed.fontStyle,
        color: computed.color,
        background: this.#backgroundOf(element),
        lineHeight: Number.isNaN(lineHeight) ? null : lineHeight,
      };
      this.#looks.set(element, look);
    }
    return look;
  }

  /** 文字の後ろに見えている地の色。透明でない背景を持つ、最も近い祖先から取る。 */
  #backgroundOf(element: Element): string {
    const visited: Element[] = [];
    let found = "#fff";
    for (let node: Element | null = element; node; node = node.parentElement) {
      const known = this.#backgrounds.get(node);
      const color = known ?? getComputedStyle(node).backgroundColor;
      if (known || !isTransparent(color)) {
        found = color;
        break;
      }
      visited.push(node);
    }
    for (const node of visited) this.#backgrounds.set(node, found);
    return found;
  }

  #createOverlay(segment: Segment, look: Look, now: number): Overlay {
    const masks = el("div", "pending");
    masks.style.setProperty("--bg", look.background);
    for (const line of segment.lines) {
      const mask = el("div", "mask");
      // 上下に 1px 広げて、原文の縁が覗かないようにする
      mask.style.cssText = `left:${line.left}px;top:${line.top - 1}px;width:${line.right - line.left}px;height:${line.bottom - line.top + 2}px`;
      masks.append(mask);
    }
    this.#ui?.masks.append(masks);
    const overlay: Overlay = {
      segment,
      look,
      masks,
      text: null,
      span: null,
      box: null,
      scale: 1,
      tries: 0,
      firstHit: now,
      lastHit: now,
      requested: false,
      result: null,
    };
    this.#overlays.set(segment, overlay);
    return overlay;
  }

  /** lens function: 文を翻訳に出す。結果は次のフレームの書き込みで描く。 */
  #request(overlay: Overlay): void {
    this.#translator.translate(overlay.segment.text).then(
      (translated) => {
        overlay.result = translated;
        this.#arrived.push(overlay);
        this.#hudDirty = true;
        this.#invalidate();
      },
      () => {
        // 翻訳できなかった文は、原文のまま見せる
        if (this.#overlays.get(overlay.segment) === overlay) this.#removeOverlay(overlay);
      },
    );
  }

  /** join: 訳文を、原文と同じ場所・同じ行送りで流し込む。 */
  #render(overlay: Overlay): void {
    const { segment, look, result } = overlay;
    const box = placeText({
      lines: segment.lines,
      box: segment.box,
      lineHeight: look.lineHeight,
      tail: segment.tail,
    });
    if (result === null || !box || overlay.text) return;

    // text expansion: 訳文が原文より長ければ、まず文字を縮める。
    // 幅は canvas で測るので、レイアウトを読まずに最初の倍率を決められる
    overlay.scale = initialScale(this.#widthOf(result, look), box.capacity);
    overlay.box = box;
    overlay.masks.className = "ready";

    const text = el("div", "text");
    text.lang = this.#translator.target;
    text.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;text-indent:${box.indent}px;line-height:${box.pitch}px;font-size:${look.size * overlay.scale}px`;
    text.style.fontFamily = look.family;
    text.style.fontWeight = look.weight;
    text.style.fontStyle = look.style;
    text.style.color = look.color;
    text.style.textAlign = box.align;
    text.style.setProperty("--bg", look.background);
    const span = el("span", "", result);
    text.append(span);
    this.#ui?.texts.append(text);
    overlay.text = text;
    overlay.span = span;
    // 見積もりどおり収まったかは、次のフレームの読み取りで確かめる
    this.#verify.push(overlay);
  }

  /** 訳文の終わりの位置(ページ座標)。 */
  #endOf(overlay: Overlay): { top: number; right: number } | null {
    const rects = overlay.span?.getClientRects();
    const last = rects?.[rects.length - 1];
    if (!last) return null;
    return { top: last.top + this.#applied.y, right: last.right + this.#applied.x };
  }

  #refit(overlay: Overlay, end: { top: number; right: number } | null): void {
    const { text, box } = overlay;
    if (!text || !box || !end || !overflows(box, end)) return;
    const next = overlay.tries < MAX_FIT_TRIES ? shrinkScale(overlay.scale) : null;
    if (next === null) {
      // これ以上は縮めない。折り返して下へはみ出すぶんは、地を敷いて読めるようにする
      text.classList.add("spill");
      return;
    }
    overlay.scale = next;
    overlay.tries += 1;
    text.style.fontSize = `${overlay.look.size * next}px`;
    this.#verify.push(overlay);
  }

  #widthOf(text: string, look: Look): number {
    this.#canvas ??= document.createElement("canvas").getContext("2d");
    if (!this.#canvas) return 0;
    this.#canvas.font = `${look.style} ${look.weight} ${look.size}px ${look.family}`;
    return this.#canvas.measureText(text).width;
  }

  #evict(): void {
    const idle: Overlay[] = [];
    for (const overlay of this.#overlays.values()) {
      if (this.#hits.has(overlay.segment)) continue;
      // 翻訳を頼む前に円が離れた文は、すぐ片付ける
      if (overlay.requested) idle.push(overlay);
      else this.#removeOverlay(overlay);
    }
    const excess = this.#overlays.size - MAX_OVERLAYS;
    if (excess <= 0) return;
    idle.sort((a, b) => a.lastHit - b.lastHit);
    for (const overlay of idle.slice(0, excess)) this.#removeOverlay(overlay);
  }

  #removeOverlay(overlay: Overlay): void {
    overlay.masks.remove();
    overlay.text?.remove();
    this.#overlays.delete(overlay.segment);
  }

  #clearOverlays(): void {
    this.#ui?.masks.replaceChildren();
    this.#ui?.texts.replaceChildren();
    this.#overlays.clear();
    this.#verify = [];
    this.#arrived = [];
  }

  // ---- UI ----

  #setRadius(radius: number): void {
    this.#radius = clampRadius(radius);
    this.#hudDirty = true;
    this.#invalidate();
  }

  #onTranslatorChange(): void {
    this.#hudDirty = true;
    this.#invalidate();
  }

  #paintHud(): void {
    const ui = this.#ui;
    if (!ui) return;
    this.#hudDirty = false;
    const translator = this.#translator;
    const native = translator.engine === "translator-api";
    ui.dot.classList.toggle("native", native);
    ui.engine.textContent = native ? "Translator API" : "mock(擬似訳)";
    ui.note.textContent =
      translator.progress === null
        ? translator.note
        : `言語モデルを取得中 ${Math.round(translator.progress * 100)}%`;
    ui.source.textContent = `${translator.source} →`;
    ui.target.value = translator.target;
    ui.download.hidden = !translator.canDownload || translator.progress !== null;
    ui.radius.value = String(Math.round(this.#radius));
    const index = this.#building ?? this.#index;
    const count = this.#index?.count ?? 0;
    const { hits, size } = translator.memory;
    ui.stat.textContent = `${count} 文${index?.done ? "" : "(解析中)"} ・ TM ${size} 件 / 再利用 ${hits} 回`;
  }

  /** レンズの UI を shadow DOM の中に組み立てる。ページの CSS は届かない。 */
  buildUi() {
    const host = el("div");
    // ページ側の CSS が host に当たっても崩れないよう、!important で固定する
    host.style.cssText =
      "all: initial !important; position: fixed !important; inset: 0 !important; z-index: 2147483647 !important; pointer-events: none !important; display: block !important;";
    const root = host.attachShadow({ mode: "closed" });
    const style = el("style", "", STYLES);

    const layer = el("div", "layer");
    const world = el("div", "world");
    // 原文を隠す板は、どの訳文よりも下に置く(隣の文の板で訳文が欠けないように)
    const masks = el("div");
    const texts = el("div");
    world.append(masks, texts);
    layer.append(world);
    const ring = el("div", "ring");

    const hud = el("div", "hud");
    const dot = el("span", "dot");
    const engine = el("span", "engine");
    const source = el("span");
    const target = el("select");
    target.title = "訳文の言語";
    const options = new Set<string>([this.#target, ...TARGET_LANGUAGES].filter(Boolean));
    for (const language of options) {
      const option = el("option", "", language);
      option.value = language;
      target.append(option);
    }
    const close = el("button", "", "×");
    close.title = "レンズを閉じる (Esc)";
    const head = el("div", "row");
    head.append(dot, engine, el("span", "grow"), source, target, close);

    const note = el("span", "note grow");
    const download = el("button", "", "言語モデルを取得");
    const status = el("div", "row");
    status.append(note, download);

    const radius = el("input");
    radius.type = "range";
    radius.min = String(MIN_RADIUS);
    radius.max = String(MAX_RADIUS);
    radius.title = "半径";
    const size = el("div", "row");
    size.append(el("span", "", "半径"), radius);

    const stat = el("div", "stat");
    const hint = el("div", "hint", "Alt + ホイール / [ ] で半径 ・ Esc で閉じる");
    hud.append(head, status, size, stat, hint);

    target.addEventListener("change", () => {
      this.#target = target.value;
      void this.#translator.configure(this.#translator.source, this.#target);
    });
    radius.addEventListener("input", () => this.#setRadius(Number(radius.value)));
    download.addEventListener("click", () => void this.#translator.download());
    close.addEventListener("click", () => this.disable());

    root.append(style, layer, ring, hud);
    document.documentElement.append(host);
    return {
      host,
      layer,
      world,
      masks,
      texts,
      ring,
      dot,
      engine,
      source,
      target,
      note,
      download,
      radius,
      stat,
    };
  }
}

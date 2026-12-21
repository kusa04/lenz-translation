// lens selection の下ごしらえ。ページのテキストノードを文(segment)に分け、
// それぞれの client rects をページ座標で覚えておく。
//
// レンズがポインタを追う間に矩形を読み直すと、訳文の層への書き込みと交互になって
// layout thrashing になる。ここで先にまとめて読んでおけば、追従中の当たり判定は計算だけで済む。
// 読み取りは手の空いた時間(requestIdleCallback)に小分けで進め、この中では DOM に書き込まない。
import type { BlockBox } from "./lens/fit";
import {
  boundsOf,
  type Circle,
  circleIntersectsRect,
  mergeLineRects,
  type Rect,
} from "./lens/geometry";
import { splitSentences } from "./lens/sentences";

/**
 * 翻訳の対象にしない要素。入力欄、コード、画像などの置換要素、ページが翻訳を断っている場所。
 * 文の途中にあれば、そこで文を切る(前後をつなげると、訳文の板がこの要素ごと覆ってしまう)。
 */
const SKIP = [
  "input",
  "img",
  "picture",
  "video",
  "audio",
  "canvas",
  "iframe",
  "object",
  "embed",
  "script",
  "style",
  "noscript",
  "template",
  "textarea",
  "select",
  "code",
  "pre",
  "kbd",
  "samp",
  "svg",
  "math",
  "[translate='no']",
  ".notranslate",
  "[contenteditable]:not([contenteditable='false'])",
].join(",");

/** 当たり判定の候補を絞るための帯の高さ(px)。ページを縦にこの幅で区切る */
const BAND = 160;

/** 文 1 つ。矩形はページ座標(スクロールしても変わらない)。 */
export interface Segment {
  text: string;
  /** 文の先頭の文字が入っている要素。字形や色はここから取る */
  element: Element;
  /** 行ごとの矩形。上から順 */
  lines: Rect[];
  bounds: Rect;
  box: BlockBox;
  /** ブロックの最後の文か */
  tail: boolean;
}

interface Group {
  block: Element;
  nodes: Text[];
  /** 対象外の要素で途中から切られたか。切られたなら、後ろにその要素が続いている */
  cut: boolean;
}

interface BlockInfo extends BlockBox {
  top: number;
  bottom: number;
}

interface Callbacks {
  onProgress: () => void;
  onDone: () => void;
}

export class SegmentIndex {
  /** これまでに見つけた文の数 */
  count = 0;
  done = false;

  readonly #root: Element;
  readonly #locale: string;
  readonly #callbacks: Callbacks;
  readonly #bands = new Map<number, Segment[]>();
  readonly #styles = new WeakMap<Element, { inline: boolean; hidden: boolean }>();
  readonly #blocks = new WeakMap<Element, Element>();
  readonly #boxes = new Map<Element, BlockInfo>();
  readonly #range = document.createRange();
  #scroll = { x: 0, y: 0 };
  #cancelled = false;

  constructor(root: Element, locale: string, callbacks: Callbacks) {
    this.#root = root;
    this.#locale = locale;
    this.#callbacks = callbacks;
  }

  start(): void {
    this.#pump(this.#work());
  }

  cancel(): void {
    this.#cancelled = true;
  }

  /** 円(ページ座標)に掛かっている文を `out` に足す。DOM には触れない。 */
  query(circle: Circle, out: Set<Segment>): void {
    const from = Math.floor((circle.y - circle.radius) / BAND);
    const to = Math.floor((circle.y + circle.radius) / BAND);
    for (let band = from; band <= to; band++) {
      for (const segment of this.#bands.get(band) ?? []) {
        if (out.has(segment) || !circleIntersectsRect(circle, segment.bounds)) continue;
        if (segment.lines.some((line) => circleIntersectsRect(circle, line))) out.add(segment);
      }
    }
  }

  #pump(work: Generator<void>): void {
    requestIdleCallback(
      (deadline) => {
        if (this.#cancelled) return;
        this.#scroll = { x: window.scrollX, y: window.scrollY };
        const end = performance.now() + Math.min(12, Math.max(4, deadline.timeRemaining()));
        do {
          if (work.next().done) {
            this.done = true;
            this.#callbacks.onDone();
            return;
          }
        } while (performance.now() < end);
        this.#callbacks.onProgress();
        this.#pump(work);
      },
      { timeout: 100 },
    );
  }

  *#work(): Generator<void> {
    // 1. テキストノードを、同じブロックに続けて並ぶもの同士でまとめる。
    //    文はリンクや強調をまたぐので、ノード単位ではなくブロック単位で文に分ける
    const groups: Group[] = [];
    const walker = document.createTreeWalker(
      this.#root,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      (node) => {
        if (!(node instanceof Element)) return NodeFilter.FILTER_ACCEPT;
        if (node.localName === "br") return NodeFilter.FILTER_ACCEPT;
        if (!node.matches(SKIP)) return NodeFilter.FILTER_SKIP;
        skipped = true;
        return NodeFilter.FILTER_REJECT;
      },
    );
    let current = null as Group | null;
    // 直前の nextNode() が、対象外の要素を飛ばしたか
    let skipped = false;
    let visited = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      visited += 1;
      if (visited % 64 === 0) yield;
      if (skipped) {
        skipped = false;
        if (current) current.cut = true;
        current = null;
      }
      if (!(node instanceof Text)) {
        // <br> は文の切れ目として扱う
        current = null;
        continue;
      }
      const parent = node.parentElement;
      if (!parent) continue;
      const block = this.#blockOf(parent);
      if (!/\S/.test(node.data)) {
        // 空白だけのノードも、語の間の空白として要る
        if (current?.block === block) current.nodes.push(node);
        continue;
      }
      if (this.#styleOf(parent).hidden) continue;
      if (current?.block !== block) {
        current = { block, nodes: [], cut: false };
        groups.push(current);
      }
      current.nodes.push(node);
    }

    // 2. いま見えている場所に近いブロックから先に測る
    for (const group of groups) {
      this.#boxOf(group.block);
      yield;
    }
    const middle = this.#scroll.y + window.innerHeight / 2;
    const distance = (group: Group) => {
      const box = this.#boxOf(group.block);
      return Math.max(0, box.top - middle, middle - box.bottom);
    };
    groups.sort((a, b) => distance(a) - distance(b));

    // 3. 文に分けて、矩形を測る
    for (const group of groups) {
      this.#measure(group);
      yield;
    }
  }

  #measure(group: Group): void {
    const starts: number[] = [];
    let text = "";
    for (const node of group.nodes) {
      starts.push(text.length);
      text += node.data;
    }
    const box = this.#boxOf(group.block);

    // 連結した文字列での位置を、(テキストノード, その中での位置) に直す。
    // 文は前から順に来るので、cursor は戻らない
    let cursor = 0;
    const locate = (offset: number, isEnd: boolean): [Text, number] | null => {
      const limit = isEnd ? offset : offset + 1;
      while ((starts[cursor + 1] ?? Number.POSITIVE_INFINITY) < limit) cursor += 1;
      const node = group.nodes[cursor];
      const start = starts[cursor];
      return node && start !== undefined ? [node, offset - start] : null;
    };

    let last: Segment | null = null;
    for (const span of splitSentences(text, this.#locale)) {
      const from = locate(span.start, false);
      const to = locate(span.end, true);
      if (!from || !to) continue;
      this.#range.setStart(from[0], from[1]);
      this.#range.setEnd(to[0], to[1]);
      const lines = mergeLineRects(
        Array.from(this.#range.getClientRects(), (rect) => ({
          left: rect.left + this.#scroll.x,
          top: rect.top + this.#scroll.y,
          right: rect.right + this.#scroll.x,
          bottom: rect.bottom + this.#scroll.y,
        })),
      );
      const bounds = boundsOf(lines);
      // display: none の中などは矩形が無い
      if (!bounds) continue;
      last = {
        text: span.text,
        element: from[0].parentElement ?? group.block,
        lines,
        bounds,
        box,
        tail: false,
      };
      this.#add(last);
    }
    // 後ろに対象外の要素が続くなら、最終行を右端まで使うとその要素に重なる
    if (last && !group.cut) last.tail = true;
  }

  #add(segment: Segment): void {
    this.count += 1;
    const from = Math.floor(segment.bounds.top / BAND);
    const to = Math.floor(segment.bounds.bottom / BAND);
    for (let band = from; band <= to; band++) {
      const list = this.#bands.get(band);
      if (list) list.push(segment);
      else this.#bands.set(band, [segment]);
    }
  }

  #styleOf(element: Element): { inline: boolean; hidden: boolean } {
    let style = this.#styles.get(element);
    if (!style) {
      const computed = getComputedStyle(element);
      const display = computed.display;
      style = {
        inline: display === "inline" || display === "contents" || display.startsWith("ruby"),
        hidden: computed.visibility !== "visible",
      };
      this.#styles.set(element, style);
    }
    return style;
  }

  /** その要素の文字が流れ込んでいるブロック(inline でない最も近い祖先)。 */
  #blockOf(element: Element): Element {
    const known = this.#blocks.get(element);
    if (known) return known;
    let block = element;
    while (block !== this.#root && this.#styleOf(block).inline && block.parentElement) {
      block = block.parentElement;
    }
    this.#blocks.set(element, block);
    return block;
  }

  #boxOf(block: Element): BlockInfo {
    let box = this.#boxes.get(block);
    if (!box) {
      const rect = block.getBoundingClientRect();
      const computed = getComputedStyle(block);
      const px = (value: string) => Number.parseFloat(value) || 0;
      const textAlign = computed.textAlign;
      const rtl = computed.direction === "rtl";
      box = {
        left: rect.left + px(computed.borderLeftWidth) + px(computed.paddingLeft) + this.#scroll.x,
        right:
          rect.right - px(computed.borderRightWidth) - px(computed.paddingRight) + this.#scroll.x,
        top: rect.top + this.#scroll.y,
        bottom: rect.bottom + this.#scroll.y,
        align: textAlign.includes("center")
          ? "center"
          : textAlign === "right" || textAlign === "end" || (rtl && textAlign !== "left")
            ? "end"
            : "start",
      };
      this.#boxes.set(block, box);
    }
    return box;
  }
}

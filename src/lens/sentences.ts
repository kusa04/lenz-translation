/** 文の範囲。`start` と `end` は元の文字列での位置(UTF-16 の単位)。 */
export interface SentenceSpan {
  start: number;
  end: number;
  /** 前後の空白を落とし、連続する空白を 1 つにした本文。翻訳にはこれを渡す */
  text: string;
}

const segmenters = new Map<string, Intl.Segmenter>();

function segmenterFor(locale: string): Intl.Segmenter {
  let segmenter = segmenters.get(locale);
  if (!segmenter) {
    try {
      segmenter = new Intl.Segmenter(locale, { granularity: "sentence" });
    } catch {
      // lang 属性が言語タグとして不正なページがある
      segmenter = new Intl.Segmenter(undefined, { granularity: "sentence" });
    }
    segmenters.set(locale, segmenter);
  }
  return segmenter;
}

/**
 * 文字列を文に分ける。文字を含まない断片(記号や数字だけ)は捨てる。
 *
 * HTML のソースにある改行は表示上ただの空白だが、Intl.Segmenter は改行を文の切れ目として扱う。
 * そこで空白類を 1 文字ずつ半角空白に置き換えてから分ける(長さが変わらないので位置はずれない)。
 */
export function splitSentences(text: string, locale: string): SentenceSpan[] {
  const flat = text.replace(/\s/g, " ");
  const spans: SentenceSpan[] = [];
  for (const { segment, index } of segmenterFor(locale).segment(flat)) {
    const body = segment.trim();
    if (body.length < 2 || !/\p{L}/u.test(body)) continue;
    const start = index + (segment.length - segment.trimStart().length);
    spans.push({ start, end: start + body.length, text: body.replace(/ {2,}/g, " ") });
  }
  return spans;
}

import { describe, expect, it } from "vitest";
import { splitSentences } from "./sentences";

describe("splitSentences", () => {
  it("文ごとに分け、元の文字列での位置を返す", () => {
    const text = "  Hello world. How are you?";
    const spans = splitSentences(text, "en");
    expect(spans.map((span) => span.text)).toEqual(["Hello world.", "How are you?"]);
    expect(spans.map((span) => text.slice(span.start, span.end))).toEqual([
      "Hello world.",
      "How are you?",
    ]);
  });

  it("ソース上の改行では文を切らず、空白 1 つに直す", () => {
    const text = "The lens follows\n      the pointer. Done.";
    const spans = splitSentences(text, "en");
    expect(spans.map((span) => span.text)).toEqual(["The lens follows the pointer.", "Done."]);
    expect(text.slice(spans[0]?.start, spans[0]?.end)).toBe("The lens follows\n      the pointer.");
  });

  it("文字を含まない断片は捨てる", () => {
    expect(splitSentences(" 12.5 % ", "en")).toEqual([]);
    expect(splitSentences("→", "en")).toEqual([]);
  });

  it("日本語の句点でも分ける", () => {
    expect(splitSentences("今日は晴れ。明日は雨。", "ja").map((span) => span.text)).toEqual([
      "今日は晴れ。",
      "明日は雨。",
    ]);
  });

  it("言語タグが不正でも落ちない", () => {
    expect(splitSentences("Hello there.", "not a tag")).toHaveLength(1);
  });
});

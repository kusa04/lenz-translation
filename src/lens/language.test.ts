import { describe, expect, it } from "vitest";
import { guessLanguage, pickTarget } from "./language";
import { pseudoTranslate } from "./mock-translate";

describe("guessLanguage", () => {
  it("lang 属性があれば、その言語の部分を使う", () => {
    expect(guessLanguage("en-US", "こんにちは")).toBe("en");
    expect(guessLanguage("pt_BR", "")).toBe("pt");
  });

  it("無ければ文字種から当てる", () => {
    expect(guessLanguage("", "これは日本語の文章です")).toBe("ja");
    expect(guessLanguage("", "한국어 문장")).toBe("ko");
    expect(guessLanguage("", "这是中文")).toBe("zh");
    expect(guessLanguage("", "Plain text")).toBe("en");
  });
});

describe("pickTarget", () => {
  it("ブラウザの言語を訳文の言語にする。原文と同じなら逃がす", () => {
    expect(pickTarget("en", "ja-JP")).toBe("ja");
    expect(pickTarget("ja", "ja")).toBe("en");
    expect(pickTarget("en", "en-US")).toBe("ja");
  });
});

describe("pseudoTranslate", () => {
  it("読める形のまま、印を付けて長くする", () => {
    const translated = pseudoTranslate("The lens follows the pointer.", "ja");
    expect(translated).toBe("[ja] Thé léñs fööllöws thé pööíñtér.");
    expect(translated.length).toBeGreaterThan("The lens follows the pointer.".length);
  });

  it("ラテン文字が無ければ印だけ付ける", () => {
    expect(pseudoTranslate("今日は晴れ。", "en")).toBe("[en] 今日は晴れ。");
  });
});

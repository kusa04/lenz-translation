import { describe, expect, it } from "vitest";
import { TranslationMemory } from "./memory";

describe("TranslationMemory", () => {
  it("登録した訳文を返し、再利用の回数を数える", () => {
    const memory = new TranslationMemory();
    const key = TranslationMemory.keyOf("mock", "en", "ja", "Hello.");
    expect(memory.get(key)).toBeUndefined();
    memory.set(key, "こんにちは。");
    expect(memory.get(key)).toBe("こんにちは。");
    expect(memory).toMatchObject({ size: 1, hits: 1, misses: 1 });
  });

  it("言語や翻訳の手段が違えば別の項目になる", () => {
    expect(TranslationMemory.keyOf("mock", "en", "ja", "Hi")).not.toBe(
      TranslationMemory.keyOf("translator-api", "en", "ja", "Hi"),
    );
    expect(TranslationMemory.keyOf("mock", "en", "ja", "Hi")).not.toBe(
      TranslationMemory.keyOf("mock", "en", "fr", "Hi"),
    );
  });

  it("上限を越えたら、使っていないものから捨てる", () => {
    const memory = new TranslationMemory(2);
    memory.set("a", "1");
    memory.set("b", "2");
    memory.get("a");
    memory.set("c", "3");
    expect(memory.get("b")).toBeUndefined();
    expect(memory.get("a")).toBe("1");
    expect(memory.get("c")).toBe("3");
  });
});

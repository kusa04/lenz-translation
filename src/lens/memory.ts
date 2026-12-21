/**
 * translation memory。同じ文を二度翻訳しないための、原文から訳文への対応表。
 * 古いものから捨てる(LRU)。いまはページを開いている間だけ保持する。
 */
export class TranslationMemory {
  /** 対応表から返せた回数 */
  hits = 0;
  /** 新しく翻訳して登録した回数 */
  misses = 0;
  readonly #entries = new Map<string, string>();
  readonly #limit: number;

  constructor(limit = 2000) {
    this.#limit = limit;
  }

  /** 翻訳の手段と言語の組が違えば、同じ原文でも別の項目にする。 */
  static keyOf(engine: string, source: string, target: string, text: string): string {
    return `${engine}|${source}>${target}|${text}`;
  }

  get size(): number {
    return this.#entries.size;
  }

  get(key: string): string | undefined {
    const value = this.#entries.get(key);
    if (value === undefined) return undefined;
    // 入れ直して「最近使った」側に寄せる
    this.#entries.delete(key);
    this.#entries.set(key, value);
    this.hits += 1;
    return value;
  }

  set(key: string, value: string): void {
    this.#entries.delete(key);
    this.#entries.set(key, value);
    this.misses += 1;
    for (const oldest of this.#entries.keys()) {
      if (this.#entries.size <= this.#limit) break;
      this.#entries.delete(oldest);
    }
  }
}

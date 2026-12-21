// lens function。文を翻訳して返す。
// Chrome 内蔵の Translator API を第一候補にし、使えないときは擬似訳(mock)で代わりを務める。
// どちらも端末の中で完結し、ページの内容を外へ送らない。
import { TranslationMemory } from "./lens/memory";
import { pseudoTranslate } from "./lens/mock-translate";

// Translator API の、ここで使う部分だけの型。
// https://developer.chrome.com/docs/ai/translator-api
type Availability = "unavailable" | "downloadable" | "downloading" | "available";

interface LanguagePair {
  sourceLanguage: string;
  targetLanguage: string;
}

interface NativeTranslator {
  translate(text: string): Promise<string>;
  destroy(): void;
}

interface TranslatorFactory {
  availability(pair: LanguagePair): Promise<Availability>;
  create(
    options: LanguagePair & { monitor?: (monitor: EventTarget) => void },
  ): Promise<NativeTranslator>;
}

export type Engine = "translator-api" | "mock";

function nativeFactory(): TranslatorFactory | undefined {
  return (globalThis as { Translator?: TranslatorFactory }).Translator;
}

export class LensTranslator {
  engine: Engine = "mock";
  /** mock で動いている理由など、HUD に出すひとこと */
  note = "";
  /** 言語モデルを取得すれば Translator API に切り替えられるか */
  canDownload = false;
  /** 言語モデルの取得の進み具合(0〜1)。取得中でなければ null */
  progress: number | null = null;
  source = "en";
  target = "ja";
  /** 訳文が変わりうる切り替え(言語・手段)のたびに増える。古い訳文を捨てる合図 */
  revision = 0;
  readonly memory = new TranslationMemory();

  #native: NativeTranslator | null = null;
  #generation = 0;
  readonly #inflight = new Map<string, Promise<string>>();
  readonly #onChange: () => void;

  constructor(onChange: () => void) {
    this.#onChange = onChange;
  }

  /** 言語の組を決め、Translator API が使えるかを調べる。 */
  async configure(source: string, target: string): Promise<void> {
    this.#generation += 1;
    const generation = this.#generation;
    this.source = source;
    this.target = target;
    this.#native?.destroy();
    this.#native = null;
    this.progress = null;
    this.#update("mock", false, "Translator API を確認中");

    const factory = nativeFactory();
    if (source === target) return this.#update("mock", false, "原文と訳文が同じ言語");
    if (!factory) return this.#update("mock", false, "Translator API が無い環境");

    let availability: Availability = "unavailable";
    try {
      availability = await factory.availability({ sourceLanguage: source, targetLanguage: target });
    } catch {
      // 対応していない言語タグでは例外になる
    }
    if (generation !== this.#generation) return;

    if (availability === "available") return this.#create(factory, generation);
    if (availability === "unavailable") {
      return this.#update("mock", false, `${source}→${target} は Translator API の対象外`);
    }
    // 取得にはユーザーの操作(user activation)が要るので、HUD のボタンから download() を呼ぶ
    this.#update("mock", true, "言語モデルが未取得");
  }

  /** 言語モデルを取得して Translator API に切り替える。クリックなどの操作の中から呼ぶ。 */
  download(): Promise<void> {
    const factory = nativeFactory();
    if (!factory) return Promise.resolve();
    return this.#create(factory, this.#generation);
  }

  /** translation memory にあれば、その訳文を返す。 */
  peek(text: string): string | undefined {
    return this.memory.get(this.#keyOf(text));
  }

  translate(text: string): Promise<string> {
    const key = this.#keyOf(text);
    const cached = this.memory.get(key);
    if (cached !== undefined) return Promise.resolve(cached);

    const pending = this.#inflight.get(key);
    if (pending) return pending;

    const native = this.#native;
    const target = this.target;
    const work = native ? native.translate(text) : mockTranslate(text, target);
    const promise = work
      .then((translated) => {
        this.memory.set(key, translated);
        return translated;
      })
      .finally(() => this.#inflight.delete(key));
    this.#inflight.set(key, promise);
    return promise;
  }

  dispose(): void {
    this.#generation += 1;
    this.#native?.destroy();
    this.#native = null;
  }

  #keyOf(text: string): string {
    return TranslationMemory.keyOf(this.engine, this.source, this.target, text);
  }

  async #create(factory: TranslatorFactory, generation: number): Promise<void> {
    try {
      // create() は、取得が要るときはユーザーの操作の中で呼ぶ必要がある。この前に await を挟まない
      const native = await factory.create({
        sourceLanguage: this.source,
        targetLanguage: this.target,
        monitor: (monitor) => {
          monitor.addEventListener("downloadprogress", (event) => {
            if (generation !== this.#generation) return;
            this.progress = (event as ProgressEvent).loaded;
            this.#onChange();
          });
        },
      });
      if (generation !== this.#generation) {
        native.destroy();
        return;
      }
      this.#native = native;
      this.progress = null;
      this.#update("translator-api", false, "");
    } catch {
      if (generation !== this.#generation) return;
      this.progress = null;
      this.#update("mock", this.canDownload, "Translator の準備に失敗");
    }
  }

  #update(engine: Engine, canDownload: boolean, note: string): void {
    this.engine = engine;
    this.canDownload = canDownload;
    this.note = note;
    this.revision += 1;
    this.#onChange();
  }
}

/** 擬似訳。本物と同じく非同期で、少し待たせて返す。 */
async function mockTranslate(text: string, target: string): Promise<string> {
  await new Promise((resolve) => setTimeout(resolve, 120 + Math.random() * 200));
  return pseudoTranslate(text, target);
}

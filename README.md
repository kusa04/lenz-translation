# lenz-translation

Web ページの上で動かせる、円形の翻訳レンズ。Chrome 拡張機能(Manifest V3)。

レンズをかざした場所だけが訳文に変わり、外側は元のまま残る。HCI でいう Magic Lens(画面上の領域と、その下の見せ方を変える操作の組)で、操作が翻訳になっている。

いまは mock の段階(どこまで出来ているかは [PROGRESS.md](PROGRESS.md))。レンズは動くが、Translator API が使えない環境では擬似訳(母音にアクセントを付けて少し長くした文)を出す。

## 使い方

`make build` のあと、`chrome://extensions` で `dist/` を読み込む。ページでツールバーのボタン(または Alt+L)を押すとレンズが出る。拡張機能を入れずに試すなら、`demo/index.html` をブラウザで開く(同じ content script を読み込む)。

| 操作                       | 動き                                         |
| -------------------------- | -------------------------------------------- |
| ポインタを動かす           | 円が付いてくる                               |
| Alt + ホイール、`[` と `]` | 半径を変える(右下のパネルのスライダーでも可) |
| 右下のパネル               | 訳文の言語の切り替え、言語モデルの取得       |
| Esc、もう一度ボタンを押す  | レンズをしまう                               |

## 作るもの

レンズを 3 段に分けて考える。

| 段             | 何をするか               | 方針                                                                                                                           |
| -------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| lens selection | どこに効かせるか         | 半径を変えられる円。テキストノードの client rects と円の交差で、対象の segment を決める                                        |
| lens function  | 何をするか               | 円に掛かった segment を文単位で翻訳する。Chrome 内蔵の Translator API を第一候補とし、結果は translation memory として使い回す |
| join           | 元の表示とどう合わせるか | 訳文の層を原文の上に重ね、`clip-path: circle()` で円の内側だけ見せる。text expansion を見込んで、訳文は折り返せるようにする    |

実装の枠は次のとおり。

- isolated world の content script としてページに入る
- レンズと訳文の層は shadow DOM に入れ、ページの CSS から切り離す
- レンズがポインタを追う間は layout thrashing を避ける(矩形の読み取りをまとめて先に行う)

## 未確認のこと

- Translator API が拡張機能の content script(isolated world)から使えるか。公式ドキュメントに記載が見つかっていない。`demo/index.html` を開いたページ本体からは見えることを確かめたが、拡張機能として読み込んだ状態ではまだ試していない。右下のパネルが「Translator API」か「mock(擬似訳)」かで分かる
- translation memory はページを開いている間だけ持つ。閉じても残すには `storage` の権限が要るので、まだ足していない
- 文の矩形は先に測って覚えておく方式なので、`position: fixed` / `sticky` の中の文字は、スクロールすると位置がずれる
- 訳文は文ごとに 1 つの字形で置く。文の中のリンクや強調は訳文に引き継がない
- 画像や canvas の中の文字は DOM に無いので、この方式では読めない

## 開発

ツールのバージョンは [mise.toml](mise.toml) に従う。

```bash
mise install        # Node と pnpm を入れる
make check          # 依存の取得・型・整形と lint・テスト・ビルド
```

`make build` で `dist/` に拡張機能が出る。Chrome の `chrome://extensions` でデベロッパーモードを有効にし、「パッケージ化されていない拡張機能を読み込む」で `dist/` を選ぶ。

| 場所                   | 中身                                                             |
| ---------------------- | ---------------------------------------------------------------- |
| `src/background.ts`    | ツールバーのボタンを押したタブに content script を入れる         |
| `src/content.ts`       | ページに入る側。押すたびに入れ直されるので、レンズを出し入れする |
| `src/view.ts`          | レンズ本体。1 フレームを「読み取り → 書き込み」に分けて描く      |
| `src/segments.ts`      | テキストノードを文に分け、矩形を先に測って覚える                 |
| `src/translator.ts`    | Translator API と擬似訳の切り替え、translation memory の利用     |
| `src/styles.ts`        | shadow DOM の中のスタイル                                        |
| `src/lens/`            | レンズの計算(円と矩形の交差など)。DOM に触れない純粋な関数を置く |
| `demo/index.html`      | 拡張機能を入れずにレンズを試すページ                             |
| `public/manifest.json` | 拡張機能のマニフェスト                                           |
| `scripts/build.mjs`    | esbuild で `dist/` に束ねる                                      |

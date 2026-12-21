# lenz-translation

Web ページの上で動かせる、円形の翻訳レンズ。Chrome 拡張機能(Manifest V3、TypeScript)。

## 先に読むもの

- 仕様と用語(lens selection / lens function / join など)の正本は [README.md](README.md)

## 約束

- ページの内容を端末の外に送らない。翻訳は Chrome 内蔵の Translator API を第一候補にする。外部の翻訳 API を足すときは、送る前にユーザーが選べるようにし、入力欄とパスワード欄は対象から外す
- 権限は最小にする。いまは `activeTab` と `scripting` だけ。`public/manifest.json` の権限や `host_permissions` を増やす変更は、理由を PR に書く
- ページを壊さない。レンズと訳文の層は shadow DOM に入れ、ページの DOM やスタイルを書き換えない
- 公開リポジトリなので、API キーや認証情報をコミットしない

## 確認

- push の前に、リポジトリの直下で `make check` を通す
- 整形で落ちたら `pnpm format` で直す

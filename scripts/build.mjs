// src を dist/ に束ねる。dist/ を Chrome の「パッケージ化されていない拡張機能を読み込む」で開く。
import { cp, rm } from "node:fs/promises";
import { build } from "esbuild";

await rm("dist", { recursive: true, force: true });

await build({
  entryPoints: ["src/background.ts", "src/content.ts"],
  outdir: "dist",
  bundle: true,
  // content script は ES module として読み込めないので、1 ファイルの IIFE にする
  format: "iife",
  target: "chrome138",
  sourcemap: true,
  logLevel: "info",
});

await cp("public", "dist", { recursive: true });

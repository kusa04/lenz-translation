/** レンズで選べる訳文の言語。 */
export const TARGET_LANGUAGES = ["ja", "en", "zh", "ko", "es", "fr", "de"] as const;

/**
 * ページの言語を決める。`<html lang>` があればそれを使い、無ければ本文の文字種から当てる。
 * 返すのは言語の部分だけ(`en-US` なら `en`)。
 */
export function guessLanguage(declared: string, sample: string): string {
  const primary = declared.trim().split(/[-_]/)[0]?.toLowerCase() ?? "";
  if (/^[a-z]{2,3}$/.test(primary)) return primary;
  if (/[\u3040-\u30ff]/.test(sample)) return "ja";
  if (/[\uac00-\ud7af]/.test(sample)) return "ko";
  if (/[\u4e00-\u9fff]/.test(sample)) return "zh";
  return "en";
}

/** 訳文の言語を決める。原文と同じになるなら、英語か日本語へ逃がす。 */
export function pickTarget(source: string, preferred: string): string {
  const primary = preferred.split("-")[0]?.toLowerCase() || "ja";
  if (primary !== source) return primary;
  return source === "en" ? "ja" : "en";
}

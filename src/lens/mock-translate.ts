const ACCENTED: Record<string, string> = {
  a: "á",
  e: "é",
  i: "í",
  o: "ö",
  u: "ü",
  c: "ç",
  n: "ñ",
  A: "Å",
  E: "É",
  O: "Ø",
  U: "Ü",
};

/**
 * Translator API が使えないときの代役(擬似訳)。本物の訳ではない。
 * 元の文が読める形のまま、訳文らしく見た目と長さを変える:
 * 母音にアクセントを付け、3 つに 1 つを重ねて 1〜2 割ほど長くする(text expansion の再現)。
 * ラテン文字を含まない文は、前後に印を付けるだけにする。
 */
export function pseudoTranslate(text: string, target: string): string {
  let vowels = 0;
  const body = text.replace(/[aeioucnAEOU]/g, (letter) => {
    const accented = ACCENTED[letter] ?? letter;
    if (!/[aeiou]/.test(letter)) return accented;
    vowels += 1;
    return vowels % 3 === 0 ? accented + accented : accented;
  });
  return `[${target}] ${body}`;
}

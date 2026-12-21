// ページに入る側(isolated world)。ツールバーのボタンを押すたびに background から
// このファイルが入れ直されるので、2 回目以降は最初に作ったレンズを出し入れするだけにする。
import { Lens } from "./view";

const scope = globalThis as typeof globalThis & { __lenzTranslation?: Lens };
if (!scope.__lenzTranslation) scope.__lenzTranslation = new Lens();
scope.__lenzTranslation.toggle();

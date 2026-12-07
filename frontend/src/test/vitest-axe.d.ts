// vitest-axe 0.1.0 の型は古い Vitest の書き方（Vi 名前空間）なので、今の Vitest に合わせて宣言し直す。
// 型引数は Vitest の宣言とそろえないと合体できないので、any のまま書く
/* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import type { AxeMatchers } from "vitest-axe/matchers";

declare module "vitest" {
  interface Assertion<T = any> extends AxeMatchers {}
  interface AsymmetricMatchersContaining extends AxeMatchers {}
}

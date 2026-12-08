# 4 軸評価の入力の部品の実装

Type: task
Status: open
Blocked by: 17

## Question

「[投稿フローの操作](17-post-flow-interaction.md)」で共通の部品にすると決めた `RatingInput` を `frontend/src/components/` に実装する。縦切り 3（投稿）・縦切り 4（編集）のフォームが、React Hook Form につなぐだけで使えるところまで。

- 軸 1 つ分：`<fieldset>`（`<legend>` に軸のアイコンと名前）＋見えなくした `<input type="radio">` 5 つ＋ラベルの星＋選んだ数字（未選択は「−」）。読み上げは「3、5 段階中」
- 値は `number | null`（最初は未選択）。エラーは `<fieldset>` に `aria-describedby` で結ぶ（ラジオボタンに `aria-invalid` は付けない）
- 星の色・大きさは表示用の `StarRating` とそろえ、押す場所は 44px（`--spacing-tap`）。マウスを乗せたら、その数まで星を点ける
- 状態（未選択・選択・エラー・フォーカス）を Storybook で並べ、vitest-axe で確かめる。手で確かめる項目（矢印キー・VoiceOver）を [docs/accessibility-manual-checks.md](../../../docs/accessibility-manual-checks.md) に足す
- 作り方は「[共通の部品の実装](15-common-components-impl.md)」と同じ。見た目は試作 `prototype/post-flow` の A の `StarRadios` を土台にし、コードはそのまま持ち込まず書き直す
- 軸のカード（角 8px・薄い枠線・影なし）とコメント欄は縦切りの `SeatReportForm` で組む。この部品には入れない

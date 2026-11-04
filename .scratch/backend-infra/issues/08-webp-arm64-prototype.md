# WebP エンコーダーの arm64 での実測

Type: prototype
Status: resolved（2026-10-26）
Blocked by: 05, 06

## Question

「画像処理ライブラリの調査」の候補で、スマホの写真（数 MB の JPEG）を WebP に変換し、arm64 の Lambda で処理時間とメモリを測る。遅すぎれば JPEG で出力する案と比べる。

- コードは捨てる前提で `prototype/webp-arm64` ブランチに置き、develop にはマージしない
- 作った AWS のリソースは測り終えたら消す
- 結果（メモリ設定ごとの時間、出力の大きさ、見た目）を表にして残す

## Answer

**deepteams/webp の品質 75 で WebP にし、縮小は `golang.org/x/image/draw` の ApproxBiLinear にする。** JPEG には切り替えない。見た目は比較ページで確認し、Approx の縮小の粗さも q75 のにじみも気にならなかった。

試作：ブランチ `prototype/webp-arm64`（`prototype/webp-arm64/README.md` に表と動かし方、生のデータは `results-local.jsonl`）。Lambda での実測は「作業用の AWS 認証」の後に回すと決め、今回はローカル（Apple M4、`GOMAXPROCS=1`、`CGO_ENABLED=0`）だけで測った。入力はスマホの写真 3 枚（5712×4284、2.9〜3.7MB、すべて Orientation 6）。

- **エンコーダー**：deepteams q75 はエンコード約 170ms で 41〜80KB。gen2brain q75 は約 340ms で 40〜93KB、JPEG q75 は約 21ms で 101〜178KB。WebP は JPEG の半分以下の大きさ。
- **時間とメモリの大半は縮小**：CatmullRom は約 360ms・1 枚のピーク 270〜320MB、ApproxBiLinear は約 21ms・60〜86MB。デコードは約 140ms。deepteams q75 ＋ Approx の合計は 310〜390ms。
- **向きの補正**：APP1 の IFD0 から Orientation を読み、縮小した後に画素を並べ替える自作の処理（約 80 行）で 3ms。`imaging` は使わない。
- **EXIF**：出力に残らない。WebP は VP8X なしの単純な形式になる。
- **残るリスク**：deepteams は 2026-02 からの新しいライブラリ。`Encode(w, img, opts)` の形は gen2brain とほぼ同じなので、問題が出たら gen2brain（約 2 倍遅い）に差し替えられる。
- **後続へ**：Lambda のメモリ設定と実際の時間は「[画像変換の Lambda のメモリ設定の実測](20-image-lambda-memory.md)」で測る。

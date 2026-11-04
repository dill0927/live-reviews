# 画像処理ライブラリの調査

Type: research
Status: resolved（2026-10-26）
Blocked by:

## Question

画像変換の Lambda（Go、arm64、cgo なし。ADR 0003）で使うライブラリの候補を集める。

- cgo を使わない WebP エンコーダーの候補（純 Go、WebAssembly 経由など）。保守の状況、ライセンス、公表されている速度
- EXIF の Orientation（写真の向き）を読んで補正する方法と、EXIF を確実に取り除く方法
- iPhone の HEIC の扱い：ブラウザ側で JPEG に変換する方法（ライブラリ、Safari での挙動）と、サーバー側で扱う方法
- 比較用に、JPEG で出力する場合（標準ライブラリ）の品質と大きさの目安

申し送り元：[画像パイプラインの決定](../../seki-repo-replace/issues/08-image-pipeline-decision.md)

## Answer

調査結果：[画像処理ライブラリ調査](../../../docs/research/image-libraries.md)

cgo なしで写真向け（lossy）の WebP を作れるのは 3 つ。どれも新しく、Lambda の arm64（1 vCPU 前後）での速度は公表されていないので、実測で選ぶ。向きの補正は自前で 1 段足す必要があり、EXIF は再エンコードで確実に消える。

- **WebP エンコーダー（cgo なし・lossy 可）**：`gen2brain/webp`（libwebp を WASM → wasm2go で Go に変換、MIT、2024〜）、`deepteams/webp`（純 Go、MIT、2026-02〜）、`gen2brain/vpx`（純 Go、BSD-3、2026-08〜）。`nativewebp` は lossless のみ、`chai2010`・`kolesa-team` は cgo が必要で対象外。
- **公表されている速度**：deepteams の README（M5 Max・18 コア・1536×1024）で lossy のエンコードが deepteams 48.2ms、gen2brain/webp 58.0ms。Lambda は 1,769MB で 1 vCPU 相当なので、そのまま当てはまるかは未確認。
- **向きの補正**：Go 標準は EXIF の Orientation を読まない。`disintegration/imaging` の `AutoOrientation(true)`（2023 以降更新なし）を使うか、tag 0x0112 を読む処理を自分で書く（約 120 行）。
- **EXIF の除去**：`image.Image` にはメタデータを持つ場所がないので、デコード → エンコードすれば JPEG でも WebP でも EXIF は出力に残らない。実測で出力に `EXIF` チャンクがないことを確かめる。
- **HEIC**：`accept` に JPEG などを具体的に並べると、Safari が HEIC を JPEG に変換してくれる（WebKit バグ 267277・292350）。ほかに JS ライブラリ（`heic-to` は LGPL）や、サーバー側の `gen2brain/heic`・`gen2brain/h265` もあるが新しく、HEVC の特許の扱いは未確認。
- **JPEG（標準ライブラリ）**：既定の品質は 75、4:2:0、ハフマン表は固定。出力サイズの公式な目安はなく、実測で比べる。
- **チケット 08 で試す候補**：① `gen2brain/webp`（`-tags nodynamic`）、② `deepteams/webp`、③ 基準として Go 標準の `image/jpeg`（余裕があれば `gen2brain/vpx` も）。

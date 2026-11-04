# 画像変換の Lambda のメモリ設定の実測

Type: prototype
Status: resolved（2026-11-02）
Blocked by: 08, 09

## Question

「[WebP エンコーダーの arm64 での実測](08-webp-arm64-prototype.md)」で決めた処理（`image/jpeg` でデコード → ApproxBiLinear で長辺 1600px → 向きの補正 → deepteams q75）を arm64 の Lambda で動かし、画像変換の Lambda のメモリ設定とタイムアウトを決める。

- ブランチ `prototype/webp-arm64` の `pipeline` パッケージをそのまま使い、S3 から読んで変換する Lambda のハンドラーを足す
- メモリ設定（例：256MB・512MB・1024MB・1769MB）ごとに、段階ごとの時間、`REPORT` 行の `Max Memory Used` と `Init Duration` を表にする
- ローカル（M4）では 1 枚のピークが 60〜86MB、合計 310〜390ms だった。Lambda との差を見る
- 写真はリポジトリ外のもの（`~/Downloads/lambda_zip/img`）を使い、S3 には測る間だけ置く
- 作った AWS のリソースは測り終えたら消す

補足（「[Go のディレクトリとレイヤー構成](11-go-layout.md)」から）：本番の画像変換の入口は `cmd/image-lambda` で、`lambda.Start` で S3 イベントを受ける（Lambda Web Adapter は使わない）。試作も同じ形にする。

補足（「[画像のアップロードと変換の詳細](13-image-upload-details.md)」から）：入力の上限は 15MB・5,000 万画素（`image.DecodeConfig` で先に確かめる）。上限に近い画像（iPhone の 48MP の JPEG など）でもメモリが足りる設定にする。PNG も受け付ける。

## Answer

**画像変換の Lambda はメモリ 1024MB・タイムアウト 10 秒にする。** `GOMEMLIMIT` は付けない。投稿してから WebP ができるまで、ふつうの写真で約 1.5 秒かかる（アップロードは別）が、その間 `processing` を見せることで許容する。

試作：ブランチ `prototype/webp-arm64`（`cmd/lambda` と `scripts/`、表は README、生のデータは `results-lambda.jsonl`）。arm64・`provided.al2023` の Lambda を CLI で作り、S3 の通知の代わりに同じ形のイベントを `aws lambda invoke` で渡して、メモリ 4 通り × 6 枚 × 3 回を測った。作ったもの（関数・ロール・バケット・ロググループ）は測り終えて消した。

入力は前回の写真 3 枚（12MP の JPEG）に、上限に近い 3 枚を足した 6 枚：拡大した 48MP の JPEG（9MB）、写真の PNG（7MP、8MB）、単純な図柄の 48MP の PNG（1MB。デコード後のメモリが最大になる）。

| メモリ | 12MP の写真 | 48MP の JPEG | 48MP の PNG | Max Memory Used |
|---|---|---|---|---|
| 256MB | 5.7〜6.2 秒 | 9.3 秒 | 5.9 秒（1 回目は OOM） | 256MB |
| 512MB | 3.8〜4.2 秒 | 6.1 秒 | 3.7 秒 | 510MB |
| 1024MB | 1.4〜1.6 秒 | 2.2 秒 | 1.4 秒 | 542MB |
| 1769MB | 1.2〜1.3 秒 | 1.8 秒 | 1.2 秒 | 534MB |

- **メモリ**：12MP の写真だけなら 173MB で足りるが、48MP を通すと Go のメモリが約 540MB まで増え、その実行環境のあいだ下がらない。256MB は 48MP の PNG で落ち、512MB は上限ぎりぎり（Go は Lambda の上限を知らない）。1024MB なら約 2 倍の余裕がある。
- **時間と料金**：512MB → 1024MB で 2.7 倍速い（1 vCPU に満たない設定は CPU の割り当てが不利）。1 枚あたりの GB 秒は 1024MB が 1.5 で、256MB と同じく最安。1769MB は 0.3 秒しか縮まず 1.4 倍高い。無料枠（月 40 万 GB 秒）で月約 26 万枚。
- **タイムアウト**：一番重い 48MP の JPEG（2.2 秒）＋コールドスタートの約 4 倍。止まったときの無駄な課金と、一時的な遅れでの失敗扱いの間をとった。
- **コールドスタート**：Init Duration は 82〜108ms で気にしなくてよい。
- **ローカルとの差**：1769MB（1 vCPU）でもローカル（M4）の約 3 倍遅い（デコード 140 → 460ms、エンコード 170 → 550ms）。

申し送り：

- 縦切り「画像付きの投稿」へ：Terraform の `images` モジュールの Lambda は `memory_size = 1024`・`timeout = 10`・`architectures = ["arm64"]`・`runtime = "provided.al2023"`。ビルドは `-tags lambda.norpc`。

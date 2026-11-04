# 画像処理ライブラリ（WebP エンコーダー・向きの補正・EXIF 除去・HEIC）調査

- 調査日: 2026-10-26
- 前提構成: 座席レポの画像は、ブラウザから S3 に presigned POST でアップロードし、S3 イベントで起動する Go の Lambda（provided.al2023、arm64、`CGO_ENABLED=0`）が EXIF を取り除いた決まったサイズ（長辺の最大 1600px）の画像を作る。元画像は変換に成功したら消す（docs/adr/0003）。出力は WebP の予定で、遅すぎれば Go 標準の JPEG に切り替える
- 根拠: 一次情報（各ライブラリの GitHub リポジトリの README・ソースコード・LICENSE・タグ、Go の標準ライブラリのソースコード、libwebp の WebP コンテナ仕様、WebKit の公式ブログとバグトラッカー、MDN、AWS Lambda の公式ドキュメント）。保守の状況は GitHub API で 2026-10-26 に取得した値。速度は各リポジトリが自分で公表している数値で、第三者の検証はしていない。確認できなかった点は「未確認」と書いた

## 用語

- **cgo**: Go から C のコードを呼ぶ仕組み。使うと C コンパイラと C のライブラリ（libwebp など）がビルド環境と実行環境の両方に必要になる。`CGO_ENABLED=0` だと使えない
- **純 Go（pure Go）**: Go だけで書かれたコード。`GOARCH=arm64 CGO_ENABLED=0 go build` だけで Lambda 用のバイナリができる
- **WASM 経由**: C のライブラリ（libwebp）を WebAssembly にコンパイルし、それを Go で動かす方式。`wazero` は WASM を Go の中で実行するランタイム、`wasm2go` は WASM を Go のソースコードに変換するツール。どちらも cgo は不要
- **lossy / lossless**: lossy（非可逆、WebP では VP8）は写真向けで小さくなる。lossless（可逆、VP8L）は元の画素を完全に残すので、写真だと大きくなる
- **NEON**: arm64 の SIMD 命令（1 命令で複数の画素をまとめて計算する命令）。Lambda の arm64（Graviton）でも使える
- **EXIF**: JPEG などに埋め込まれる撮影情報。カメラの機種、撮影日時、GPS の位置情報、写真の向き（Orientation）などが入る

## 要約

1. **cgo なしで lossy の WebP を作れるのは 3 つ**: `gen2brain/webp`（libwebp を WASM → wasm2go で Go に変換）、`deepteams/webp`（純 Go、libwebp の移植）、`gen2brain/vpx`（純 Go、libwebp の移植）。`HugoSmits86/nativewebp` は純 Go だが lossless しか作れず、写真には向かない。`chai2010/webp`・`kolesa-team/go-webp` は cgo が必要なので対象外。
2. **公表されている速度**: `deepteams/webp` の README の比較（Apple M5 Max・1536×1024・品質 75）では lossy のエンコードが deepteams 48.2ms、gen2brain/webp 58.0ms、chai2010（cgo）77.1ms。`gen2brain/vpx` は「lossy エンコードは libwebp の 1.11 倍遅い」と書いている。どれも Lambda arm64・1 vCPU での数値ではないので、実測が必要。
3. **保守の状況**: 3 つとも 2026 年に作られたか大きく作り直された新しいもの。`gen2brain/webp` は 2024 年からある（最新 v0.6.4）。`deepteams/webp` は 2026-02 作成、`gen2brain/vpx` は 2026-08 作成で、利用者はまだ少ない（スター 40・11）。
4. **向きの補正**: Go の標準ライブラリは EXIF の Orientation を読まない。`disintegration/imaging` の `AutoOrientation(true)` を使うか、同じことを自分で書く（JPEG の APP1 から tag 0x0112 を読むだけで、`imaging` の実装は約 120 行）。
5. **EXIF の除去**: Go の `image.Image` には EXIF を持つ場所がないので、「デコード → `image.Image` → エンコード」すれば、JPEG（標準ライブラリ）でも WebP（調べた 3 つ）でも EXIF は出力に残らない。WebP の EXIF は `EXIF` チャンクという任意の部品で、エンコーダーに明示して渡さない限り書かれない。
6. **HEIC**: いちばん手間が少ないのは、`<input type="file">` の `accept` に JPEG などを具体的に並べて HEIC を入れない方法。WebKit は「受け付ける画像の種類が限定されているときだけ、HEIC を JPEG に変換する」動きになっている（iOS は 2024-03 の修正から）。サーバー側で読むなら `gen2brain/heic`（WASM）か `gen2brain/h265`（純 Go）があるが、どちらも新しい。
7. **実測（チケット 08）で試す候補**: ① `gen2brain/webp`、② `deepteams/webp`、③ 比較の基準として Go 標準の `image/jpeg`。余裕があれば `gen2brain/vpx` も。

---

## 1. cgo なしの WebP エンコーダー

### 1.1 比較表

| ライブラリ | 方式 | lossy | 最新タグ（日付） | 作成 / 最終 push | ライセンス | arm64 | 公表されている速度 | 最低 Go |
|---|---|---|---|---|---|---|---|---|
| `github.com/gen2brain/webp` | libwebp を WASM にし、wasm2go で Go に変換。システムに libwebp があれば purego で使う | ○ | v0.6.4（2026-07-01） | 2024 / 2026-08-15 | MIT（同梱の libwebp は `lib/LICENSE.libwebp`） | ○（変換後は普通の Go なので CPU の種類に依存しない） | 自分では公表なし。deepteams の表で lossy 58.0ms | 1.23 |
| `github.com/deepteams/webp` | 純 Go（libwebp の移植）。NEON・SSE2/AVX2 のアセンブリあり | ○ | v1.2.8（2026-09-22） | 2026-02-10 / 2026-09-22 | MIT（libwebp の BSD の表記も同梱） | ○（NEON あり） | lossy 48.2ms・lossless 117.0ms（下記の条件） | 1.24.2 |
| `github.com/gen2brain/vpx` | 純 Go（libwebp の移植、libwebp とバイト単位で同じ出力と記載）。NEON あり | ○ | v0.2.1（2026-08-18） | 2026-08-15 / 2026-09-18 | BSD-3-Clause | ○（NEON あり。`-tags noasm` で純 Go のみ） | 「lossy エンコードは libwebp の 1.11 倍遅い」 | 1.26.4 |
| `github.com/HugoSmits86/nativewebp` | 純 Go | **×（lossless のみ）** | v1.3.0（2026-05-10） | — / 2026-05-10 | MIT | ○ | PNG より 17〜57% 速い（lossless） | — |
| `github.com/chai2010/webp` | **cgo**（libwebp の C ソースを同梱） | ○ | — | — / 2025-04-06 | BSD-3-Clause | — | — | — |
| `github.com/kolesa-team/go-webp` | **cgo**（libwebp が必要） | ○ | — | — / 2026-01-24 | MIT | — | — | — |
| `golang.org/x/image/webp` | 純 Go | デコードのみ | — | — | BSD-3-Clause | ○ | — | — |

出典:
- https://github.com/gen2brain/webp （README: "Based on libwebp compiled to WASM and transpiled to pure Go with wasm2go (CGo-free)." "The library will first try to use a dynamic/shared library (if installed) via purego and will fall back to the transpiled Go."、ビルドタグ `nodynamic` で純 Go 版に固定。`go.mod`・`lib/` を確認）
- https://github.com/deepteams/webp （README: "Pure Go encoder and decoder for the WebP image format. Zero dependencies, zero CGo."、LICENSE）
- https://github.com/gen2brain/vpx （README: "A port of libwebp, byte-exact against it. No CGo, no dependencies."）
- https://github.com/HugoSmits86/nativewebp （README: "Currently, the encoder supports only WebP lossless images (VP8L)."）
- https://github.com/chai2010/webp （リポジトリの説明に「该项目不再维护（このプロジェクトはもう保守しない）」）
- https://github.com/kolesa-team/go-webp （README: "using C binding for Google libwebp"）
- 作成日・最終 push・スター数・タグは GitHub API（`gh api repos/<owner>/<repo>`、タグの日付はそのコミットの日付）で 2026-10-26 に取得

> 前回の調査（docs/research/image-pipeline.md）では `gen2brain/webp` を「WASM を wazero で実行」と書いていたが、現在の README では wasm2go で Go に変換する方式に変わっている（wazero は依存にない。`go.mod` の依存は `purego` だけ）。

### 1.2 公表されている速度の読み方

`deepteams/webp` の README に、他のライブラリと並べた表がある（同じリポジトリの作者が測ったもの）。

- 条件: Apple M5 Max（macOS、arm64）、Go 1.27.0、`GOMAXPROCS=18`、2026-09-22、v1.2.8。画像は 1536×1024 の PNG、lossy は品質 75
- エンコード（lossy）: deepteams 48.2ms / gen2brain/webp（WASM）58.0ms / chai2010（cgo）77.1ms
- エンコード（lossless）: deepteams 117.0ms / gen2brain/webp 191.5ms / nativewebp 281.2ms / chai2010 951.4ms
- README 自身の注意書き: 「B/op は Go のヒープの割り当てだけで、WASM などのメモリは含まない」「lossy のエンコードは行単位で並列化しており、コア数に応じて速くなる」

出典: https://github.com/deepteams/webp#performance

`gen2brain/vpx` の README は「lossy のエンコードは libwebp より 1.11 倍遅い」「スレッドを使うと lossy のエンコードが 1.55 倍速くなる」と書いている。測った環境は書かれていない（**未確認**）。

出典: https://github.com/gen2brain/vpx

**Lambda との違い**: Lambda の CPU はメモリの設定に比例し、"At 1,769 MB, a function has the equivalent of one vCPU"。メモリは 128MB〜10,240MB。つまり 1.7GB 以下では CPU は 1 個分以下で、上の表のような 18 コアでの並列化の効果は出ない。表の順位が Lambda でも同じになるかは**未確認**で、実測が必要。

出典: https://docs.aws.amazon.com/lambda/latest/dg/configuration-memory.html

### 1.3 メモリの目安（計算）

公式の数値はないので、画素数からの計算だけ載せる。デコードした画像を RGBA（1 画素 4 バイト）で持つと:

- 1,200 万画素（4032×3024）: 約 49MB
- 4,800 万画素（8064×6048）: 約 195MB

Go の JPEG デコーダーは `image.YCbCr`（4:2:0 なら 1 画素あたり約 1.5 バイト）を返すので、デコード直後はこれより小さい。縮小（長辺 1600px）した後の画像は 1600×1200 で約 7.7MB（RGBA）。エンコーダー内部の作業領域は**未確認**（deepteams の表の B/op は 1536×1024 で lossy 1.24MB だが、WASM 側のメモリは含まない）。

### 1.4 縮小（リサイズ）

どの WebP ライブラリも縮小の機能は持っていないので、別に用意する。

- `golang.org/x/image/draw`: `NearestNeighbor`・`ApproxBiLinear`・`BiLinear`・`CatmullRom` の補間を持つ（Go チームの準標準ライブラリ）。出典: https://github.com/golang/image/blob/master/draw/scale.go
- `github.com/disintegration/imaging`: `imaging.Resize`・`imaging.Fit` など。向きの補正も一緒にできる（2 章）。最終 push は 2023-09-21

---

## 2. EXIF の Orientation（写真の向き）の補正

### 2.1 Orientation とは

スマホは写真を「センサーの向き」のまま保存し、「表示するときに何度回すか」を EXIF の Orientation（tag 番号 274 = 0x0112）に書く。値は 1〜8 で、例えば:

- 1: そのまま
- 3: 180 度回す
- 6: 時計回りに 90 度回す（縦持ちで撮った写真によくある）
- 8: 反時計回りに 90 度回す
- 2・4・5・7: 左右・上下の反転を含むもの

出典: CIPA DC-008（Exif 規格）。Orientation は IFD0 の tag 274、SHORT、既定値 1 と定義されている。英訳版は https://www.cipa.jp/std/documents/e/DC-008-2012_E.pdf （最新は Exif 3.1 の DC-008-Translation-2026、https://www.cipa.jp/e/std/history_sec.html ）。PDF の本文は今回の環境では読めず、値と回転の対応は下の `imaging` のソースコードの定数で確認した（規格の表そのものとの照合は**未確認**）。

### 2.2 補正しないと何が起きるか

- Go の `image/jpeg` は APP1（EXIF が入る場所）を読み飛ばすので、Orientation は反映されない（前回の調査 docs/research/image-pipeline.md 5 章で確認済み）
- 変換後の画像からは EXIF が消えるので、ブラウザも回せない。つまり、縦に撮った写真が横倒しで配信される
- ブラウザの CSS `image-orientation` の初期値は `from-image`（EXIF に従って回す）で、全ブラウザで使える（MDN で Baseline: Widely available、2020-04 から）。元画像をブラウザで直接プレビューする場合は、正しい向きで見える。出典: https://developer.mozilla.org/en-US/docs/Web/CSS/image-orientation

### 2.3 選択肢

| 方法 | 内容 | 保守 | ライセンス | 出典 |
|---|---|---|---|---|
| `disintegration/imaging` の `AutoOrientation(true)` | `imaging.Decode(r, imaging.AutoOrientation(true))` で、デコード後に Orientation に従って回転・反転する。JPEG の APP1 から tag 0x0112 だけを読む | 最終 push 2023-09-21（スター 5.7k） | MIT | https://github.com/disintegration/imaging （README の FAQ、`io.go` の `readOrientation`・`fixOrientation`） |
| 自分で書く | `imaging` と同じく、JPEG の SOI → APP1 → `Exif\0\0` → TIFF ヘッダー（バイト順 II/MM）→ IFD0 から tag 0x0112 を探す。回転・反転は `image.NRGBA` の画素を入れ替えるだけ | — | — | 同上のソースコードが参考になる（約 120 行） |
| `evanoberholster/imagemeta` | EXIF・XMP を読む。JPEG・HEIC・AVIF などに対応 | 最終 push 2026-09-27 | MIT | https://github.com/evanoberholster/imagemeta |
| `dsoprea/go-exif` | EXIF の読み書き（多機能） | 最終 push 2024-04-04 | MIT | https://github.com/dsoprea/go-exif |
| `rwcarlsen/goexif` | EXIF を読む | 最終 push 2022-11-26 | BSD-2-Clause | https://github.com/rwcarlsen/goexif |

- 使うのは Orientation の値 1 つだけなので、EXIF 全体を読むライブラリは必須ではない。
- `gen2brain/webp` の `Options.AutoRotate` は「WebP をデコードするとき」用（コメント: "applies the EXIF orientation to the decoded image (Decode/DecodeAll only)"）で、入力が JPEG の今回の用途には使えない。出典: https://github.com/gen2brain/webp/blob/master/webp.go

---

## 3. EXIF の除去

- **JPEG で出す場合**: Go の `image/jpeg` のエンコーダーは EXIF を書かない（前回の調査で確認済み）。
- **WebP で出す場合**: WebP では EXIF は `VP8X` という拡張ヘッダー付きの形式の、任意の `EXIF` チャンクに入る（"An optional 'EXIF' Chunk with Exif metadata."、VP8X ヘッダーの E フラグは "Set if the file contains Exif metadata."）。調べた 3 つのエンコーダーは `image.Image` を受け取って画素だけを書く。`gen2brain/webp` の `Options` には品質・lossless・Method・Exact・AutoRotate しかなく、`gen2brain/vpx` の `EncodeOptions` も品質・lossless・Method・Exact・Threads だけ。`deepteams/webp` は EXIF を書く機能（`mux` パッケージ）を持つが、`Encode` のオプションの表に EXIF の項目はない。
  出典: https://github.com/webmproject/libwebp/blob/main/doc/webp-container-spec.txt 、各リポジトリの README・`webp.go`
- **なぜ確実に消えるか**: Go の `image.Image` は「画素の集まり」を表すインターフェースで、メタデータを持つ場所がない。デコードした時点で EXIF は手元から消え、エンコーダーにもう一度渡さない限り出力に入らない。
- **確認の方法（チケット 08 で）**: 出力の WebP の先頭を見て、`VP8X` がないか、あっても E フラグが立っていないことを確かめる（`deepteams/webp` の `GetFeatures` や CLI の `gwebp info`、libwebp の `webpinfo` で見られる）。

---

## 4. iPhone の HEIC の扱い

HEIC は iPhone のカメラが標準で使う形式（HEVC という動画の圧縮方式で写真を保存したもの）。Go の標準ライブラリでは読めない。

### 4.1 ブラウザ側で JPEG にする

**A. `accept` 属性で Safari に変換させる**

- WebKit のバグ 267277「[iOS] Avoid transcoding images on file inputs unless the set of image types is explicitly restricted」（2024-03-05 に 275726@main で修正）。説明: "Currently, on iOS, HEIC is unconditionally transcoded to JPEG." "We should match the macOS WebKit behavior, where this conversion only happens if the set of image types is restricted"。
  - つまり修正後は、`accept="image/*"` だと HEIC がそのまま届き、`accept="image/jpeg,image/png,..."` のように種類を限定すると JPEG などに変換される。
  - 出典: https://bugs.webkit.org/show_bug.cgi?id=267277
- WebKit のバグ 292350「harmonize codepath for Image transcoding for input and drag/drop」（2026-02-18 に 307797@main で修正）。報告: `accept` が `image/jpeg, image/png, image/gif` のとき、HEIC は最初に書いた種類（JPEG）に変換される。ドラッグ＆ドロップでも同じ変換をするように揃えた修正。
  - 出典: https://bugs.webkit.org/show_bug.cgi?id=292350
- macOS 側の元の仕組み（バグ 212489、2020）: "Allow selecting HEIF images if the 'accept' attribute includes an image MIME type that the platform can transcode the HEIF to"。出典: https://bugs.webkit.org/show_bug.cgi?id=212489
- **未確認の点**:
  - 修正 275726@main が入った iOS・Safari のバージョン。
  - 変換後の JPEG に EXIF（Orientation や GPS）が残るか、画素がすでに回転済みか。どちらでもサーバーで EXIF を消し向きを補正するので結果は同じになるはずだが、実機での確認が必要。
  - iOS の Chrome なども WebKit を使うので同じ動きになると考えられるが、公式の記述は見つからなかった。
- 注意: `image/heic` を `accept` に入れると、Safari 17 以降で逆に JPEG が HEIC に変換されるという報告が Apple Developer Forums にある（https://developer.apple.com/forums/thread/743049 、コミュニティの報告で公式回答ではない）。HEIC を受け付けない設計なら入れない。

**B. JavaScript のライブラリで変換する**

| ライブラリ | 中身 | 保守 | ライセンス | 出典 |
|---|---|---|---|---|
| `heic-to` | libheif を WASM にしたもの。libheif の新しい版に追従（1.6.6 = libheif 1.23.6） | 最新タグ 2026-10-11 | **LGPL-3.0** | https://github.com/hoppergee/heic-to |
| `heic2any` | libheif（古い版） | 最新タグ 0.0.4 のコミットは 2023-03-29、最終 push 2024-04-11 | MIT | https://github.com/alexcorvi/heic2any |
| `libheif-js` | libheif を npm にしたもの | 最終 push 2026-10-04 | **LGPL-3.0** | https://github.com/catdad-experiments/libheif-js |

- LGPL は「ライブラリ自体を改変したら公開する」「利用者がライブラリを差し替えられるようにする」などの条件があるライセンス。フロントのバンドルに入れる場合の扱いは確認が必要。
- WASM のファイルは数 MB 規模になりうる（サイズは**未確認**）。HEIC のときだけ動的に読み込む作りにするのが普通。

**C. Safari の画像デコードとキャンバスで変換する**

- Safari 17.0 から HEIC を表示できる（"Safari 17.0 also adds support for HEIC images."）。出典: https://webkit.org/blog/14445/webkit-features-in-safari-17-0/
- Safari なら `<img>` や `createImageBitmap` で読み、`canvas.toBlob(cb, "image/jpeg", 0.9)` で JPEG にできる。ただし Chrome などは HEIC を読めないので Safari 専用。`toBlob` は PNG だけが必須で、指定した種類が使えないと黙って PNG になる。出典: https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob

### 4.2 サーバー側（Go の Lambda）で読む

| ライブラリ | 方式 | 保守 | ライセンス | 出典 |
|---|---|---|---|---|
| `github.com/gen2brain/heic` | Rust の heic デコーダーを WASM にし、wazero で実行（`wasm2go` タグで Go に変換）。libheif があれば purego で使う。デコードのみ | v0.7.2（2026-09-15） | MIT | https://github.com/gen2brain/heic |
| `github.com/gen2brain/h265` | 純 Go の HEVC・HEIC デコーダー／エンコーダー。NEON あり。コンテナの `irot`・`imir`（回転・反転）や EXIF にも対応と記載 | v0.2.3（2026-09-15）、2026-08 作成 | MIT | https://github.com/gen2brain/h265 |
| `github.com/jdeng/goheif` | libde265 の C ソースを同梱（**cgo が必要**） | v0.1.2（2026-09-18） | MIT ＋ 同梱ライブラリのライセンス | https://github.com/jdeng/goheif |

- HEIC は向きを EXIF ではなく、コンテナの `irot`（回転）・`imir`（反転）という部品で持つことがある（`h265` の README がこれらに対応と書いている）。`gen2brain/heic` がこれを反映するかは**未確認**。
- 特許: `h265` の README は "HEVC is covered by patents held by several pools and by unpooled holders; if you distribute or use this software you may need a licence from them." と書いている。サーバーで HEVC をデコードすることの特許上の扱いは**未確認**（法的な判断が必要な領域）。
- presigned POST の条件を `image/` の前方一致にすると `image/heic` も通る。サーバーで HEIC を扱わないなら、許可する `Content-Type` を JPEG・PNG などに絞る必要がある（チケット 13 で決める）。

### 4.3 選択肢のまとめ

| 案 | サーバーの手間 | フロントの手間 | 主なリスク |
|---|---|---|---|
| A. `accept` を限定して Safari に変換させる | なし | `accept` を書くだけ | 古い iOS や Safari 以外での動きが**未確認**。変換されずに HEIC が届いたら、サーバーで弾いてエラーを出す必要がある |
| B. JS ライブラリで変換 | なし | ライブラリの組み込み（数 MB の WASM） | LGPL、バンドルサイズ |
| C. サーバーで HEIC をデコード | ライブラリ追加 | なし | ライブラリが新しい、特許、向き（irot）の扱い |
| A ＋ サーバーで HEIC を拒否 | `Content-Type` を絞る | `accept` ＋ エラー表示 | HEIC で届いたときに投稿できない |

---

## 5. 比較用: Go 標準の `image/jpeg` で出力する場合

- 品質は `jpeg.Options{Quality: n}`（1〜100）、既定値は `DefaultQuality = 75`。
- エンコーダーは常にベースライン（`SOF0`）、色差 4:2:0（"We use 4:2:0 chroma subsampling."）、固定のハフマン表（"This encoder uses the same Huffman encoding for all images."、JPEG 規格の K.3 の表）。プログレッシブやハフマン表の最適化はしないので、同じ画質でも mozjpeg などの最適化したエンコーダーより大きくなりやすい（どれくらい大きいかは**未確認**）。
- 出典: https://github.com/golang/go/blob/master/src/image/jpeg/writer.go
- 長辺 1600px の写真の出力サイズの公式な目安はない（**未確認**）。前回の調査の仮定（表示用の WebP 約 300KB）と比べるため、チケット 08 で同じ画像を JPEG（品質 75・85）と WebP（品質 75・80）で出して比べる。
- 速度: 標準ライブラリなので純 Go。cgo なしで確実に動き、保守の心配もない。

---

## 6. 実測（チケット 08「WebP エンコーダーの arm64 での実測」）で試す候補

決定はしない。チケット 08 で測る候補として次を挙げる。

1. **`gen2brain/webp`（`-tags nodynamic`）**: 中身は libwebp そのもの（WASM 経由）なので出力の互換性の心配が少ない。2024 年からあり、3 つの中ではいちばん長く使われている。`nodynamic` を付けると、Lambda に libwebp があってもなくても同じ動きになる。
2. **`deepteams/webp`**: 純 Go で、自身の表ではいちばん速い。ただし 2026-02 作成で利用者が少なく、速さの一部は並列化によるもの（Lambda の 1 vCPU 前後で効くかを見る）。
3. **基準として Go 標準の `image/jpeg`**: ADR 0003 の切り替え先。WebP の時間・サイズと比べる。

余裕があれば `gen2brain/vpx`（純 Go、libwebp とバイト単位で同じ出力と記載。ただし 2026-08 作成、Go 1.26.4 以上が必要）も同じ条件で測る。

測る項目の案（チケット 08 の Question に沿って）:

- メモリの設定（例: 512MB・1024MB・1769MB）ごとの処理時間（デコード・向きの補正・縮小・エンコードを分けて）と、最大メモリ使用量（CloudWatch Logs の `REPORT` 行の `Max Memory Used`）
- 入力: iPhone の 1,200 万画素の JPEG（縦持ちで Orientation = 6 のものを含む）。4,800 万画素の写真も 1 枚
- 出力の大きさ、見た目（元と並べて比較）、EXIF が残っていないこと、向きが正しいこと
- バイナリサイズ（WASM 経由は大きくなる可能性がある。**未確認**）

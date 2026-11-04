# 画像のアップロードと変換の詳細

Type: grilling
Status: resolved
Blocked by: 07, 08

## Question

ADR 0003 と [レポ画像といいねのテーブル](../../data-model/issues/10-report-image-and-like.md) を前提に、画像の流れの細部を決める。

- 出力の形式（WebP か JPEG か。実測の結果から）と、大きさ（幅）・品質
- presigned POST の条件（サイズの上限、`Content-Type`、有効期限、キー）
- 写真の向きの補正と EXIF の除去
- HEIC の扱い
- S3 のキーの組み立て方とバケットの分け方（アップロード用・配信用）、変換に失敗したときの扱い

補足（「[エンドポイントの一覧](07-endpoint-list.md)」から）：画像のエンドポイントは `POST /report-images`（発行）と `GET /report-images/{id}`（変換が終わったか）の 2 本で、持ち主の確認はキーの `user_id` で行う。座席レポへの紐付けは投稿・編集の本文で画像の `id` を並び順どおりに送る。

補足（「[WebP エンコーダーの arm64 での実測](08-webp-arm64-prototype.md)」から）：出力は deepteams/webp の WebP（品質 75）、縮小は ApproxBiLinear、向きの補正は自作で、EXIF は再エンコードで消えると決まった。ここでは幅（長辺 1600px のままでよいか）と、残りの項目を決める。

## Resolution（2026-11-02）

### 全体像

```
ブラウザ ─ POST /report-images ─▶ Go：id を決め、presigned POST を発行（キー完全一致・1B〜15MB・5 分）
ブラウザ ─ presigned POST ─▶ S3 アップロード用  uploads/<user_id>/<id>（非公開・1 日で消すルール）
                                   │ S3 イベント（非同期）
                                   ▼
                          画像変換の Lambda：形式の判定 → 画素数の確認 → デコード → 縮小 → 向きの補正 → WebP
                                   │ ① 書く（メタデータ owner=<user_id>、タグ state=pending）② 元画像を消す
                                   ▼
                          S3 配信用  report-images/<id>.webp（OAC で CloudFront だけが読む・pending は 1 日で消すルール）
ブラウザ ─ GET /report-images/{id} ─▶ Go：ready / processing / failed
ブラウザ ─ POST /seat-reports（画像の id の並び）─▶ Go：HeadObject で存在と owner → タグを外す → DB をコミット
```

### 決めたこと

- **バケットは環境ごとに 2 つ**：アップロード用（非公開・キー `uploads/<user_id>/<id>`・1 日で消すライフサイクルルール）と配信用（CloudFront の OAC からだけ読める・キー `report-images/<id>.webp`）。1 つのバケットにプレフィックスで同居させる案は、変換の結果が再び S3 イベントを起こさないようにする条件と、「このプレフィックスだけ公開」のバケットポリシーを間違えたときに元画像が公開される余地が残るので取らなかった。費用は同じ。
- **配信用のキーに `user_id` を入れない**。退会で座席レポの `user_id` が null になると、DB から組み立てられなくなるため。持ち主は、変換の Lambda がアップロードのキーから写したメタデータ `owner=<user_id>` で確かめる。
- **変換したが投稿されなかった画像は、タグで掃除する**。Lambda は `state=pending` のタグを付けて書き、配信用のバケットに「`state=pending` は 1 日後に消す」ルールを置く。投稿と編集で画像を足すときに、Go が DB のコミットの**前に**タグを外す（後に外すと、外し損ねたときに DB が指す画像が消えるため）。DB が失敗したらタグのない画像が 1 枚残るが、許容する。一時置き場からコピーする案（キーが 2 つになり投稿が遅くなる）、残してよいとする案（途中でやめた人の写真が本人にも消せないまま残る）、DB にない画像を消す定期ジョブは取らなかった。
- **出力**：長辺 1600px で、それより小さい写真は拡大しない。サイズは 1 種類（41〜80KB と小さく、定額制の CloudFront では転送量で費用が増えないので、一覧用のサムネイルは作らない。足すときは ADR 0003 のとおり変換済みの画像から作る）。`Content-Type: image/webp`、`Cache-Control: public, max-age=31536000, immutable`（同じ `id` の中身は変わらない）。
- **形式は JPEG と PNG**。Lambda がファイルの先頭のバイトで判定し、ブラウザの名乗る形式は信用しない。向きの補正は JPEG だけ。**HEIC はサーバーで読まない**。フロントの `accept` を `image/jpeg,image/png` に限定すると、iPhone の Safari（iOS の Chrome も WebKit）が HEIC を JPEG に変換して送る。Android の主要機種（Pixel・Galaxy・Xiaomi・Xperia・AQUOS）は標準設定で JPEG なので、標準設定の写真はすべて通る。通らないのは Android で自分で HEIF をオンにした人だけ（Android の Chrome は変換しない）で、失敗にする。Lambda で HEIC を読む案（ライブラリが新しい・HEVC の特許が未確認・向きの持ち方が `irot`）と、フロントの JS で変換する案（数 MB の WASM・LGPL）は取らなかった。HEIF の人が多いと分かったら、形式の判定の 1 か所に足せる。
- **presigned POST の条件**：キーは完全一致、`content-length-range` は 1 バイト〜**15MB**（50MP の機種の JPEG は 10MB を超えうる）、有効期限は **5 分**（ファイルを選んだ直後に発行してすぐ送る）、`Content-Type` の条件は付けない（出力は作り直すので中身で判定する）。
- **画素数の上限は 5,000 万画素**。Lambda がデコードの前に `image.DecodeConfig` で縦横だけを読み、超えたら失敗にする（解凍爆弾でメモリが尽きるのを防ぐ）。iPhone の 48MP は収まり、Galaxy の 200MP モードは失敗になるが許容する。
- **画像の URL は API が返す**。レスポンスに `url`（`https://img.sekirepo.com/report-images/<id>.webp`）を入れ、ドメインは環境変数で渡す。キーの規則を知っているのは Go だけにする。
- **`GET /report-images/{id}` は 200 で `status` を返す**：配信用に本人（`owner` が JWT の `sub`）の画像があれば `ready`（`url` 付き）、アップロード用に `uploads/<sub>/<id>` があれば `processing`、どちらもなければ `failed`。Lambda は「書く → 元画像を消す」の順なので、両方がない瞬間はない。フォームは S3 へのアップロードが成功してからだけ問い合わせるので、「まだ届いていない」と「失敗」は区別しない。他人の `id` は `failed` になり、存在は漏れない。
- **変換の失敗と再試行**：やり直しても直らない失敗（JPEG・PNG 以外、壊れている、5,000 万画素超え）は WARN でログを出し、元画像を消して**正常終了**にする（AWS に再試行させない）。一時的な失敗（S3 のエラー、タイムアウト、メモリ不足）はエラーを返し、非同期呼び出しの**既定の再試行（2 回）**に任せる。尽きたら元画像は 1 日のルールで消え、その間 `GET` は `processing` を返し続け、フォームの待ち時間の上限で失敗の表示になる。**DLQ や失敗時の送り先は作らない**（後からやり直しても、ユーザーはもうフォームにいない）。気づく仕組みは「監視とログ」に任せる。
- **投稿・編集のときの画像の扱い**：新しく付ける画像ごとに、① `HeadObject` で配信用の画像があり `owner` が本人かを確かめる（違えば 422。未変換か他人かは区別しない）② タグ `state=pending` を外す ③ DB のトランザクションをコミット ④ 編集で外した画像はコミットの後に S3 から消す（データモデルで決定済み）。編集で残す画像は ① と ② を飛ばす。
- **ライフサイクルルールで消えるまでの時間は 1〜2 日**（日単位で、対象になった次の UTC 0 時に処理される）。変換に失敗した元画像は非公開のバケットに最長 2 日ほど残るが、許容する（数時間で消すには定期実行の Lambda が要る）。成功したときは Lambda がすぐ消す。

### 書いたもの

- このチケット。
- [ADR 0003](../../../docs/adr/0003-image-pipeline-pregenerate-and-drop-originals.md) の Consequences：配信用の画像の掃除（タグ）と HEIC の扱い。

### 縦切り「画像付きの投稿」で確かめる（完了条件）

- iPhone の実機（Safari）で HEIC の写真を選ぶと JPEG で届き、変換後の WebP の向きが正しいこと（変換後の JPEG に Orientation が残るか、画素が回転済みかは未確認）。
- タグを外した画像がライフサイクルルールで消えないこと、`state=pending` のまま残した画像が消えること。

### 申し送り

- [Terraform の構成](16-terraform-layout.md)へ：環境ごとのバケット 2 つ（アップロード用の 1 日のルール、配信用の `state=pending` の 1 日のルールと OAC のバケットポリシー）、アップロード用の `ObjectCreated` を画像変換の Lambda に送る S3 イベント、Lambda の権限（アップロード用の読み取りと削除、配信用の書き込みとタグ付け。API の Lambda は presigned POST の発行・`HeadObject`・タグの削除・オブジェクトの削除）。
- [監視とログ](18-monitoring-and-logs.md)へ：一時的な失敗（再試行が尽きたもの）はアラームの対象にする。やり直しても直らない失敗（WARN）は通知するかを決める。
- [画像変換の Lambda のメモリ設定の実測](20-image-lambda-memory.md)へ：入力の上限は 15MB・5,000 万画素。上限に近い画像でメモリが足りるかを確かめる。
- [秘密情報と設定値の置き場所](15-secrets-and-config.md)へ：API の Lambda に渡す設定値に、バケット名 2 つと画像のドメインが加わる。
- フロントエンドのマップへ：`<input type="file" accept="image/jpeg,image/png">`（`image/*` や `image/heic` を入れると Safari が変換しない）。選んだファイルの `type` が JPEG・PNG でなければ、アップロードの前に「この形式は使えません。カメラの設定で JPEG にしてください」と出す。
- UI/UX のマップへ：フォームが `processing` を待つ時間の上限と、`failed` のときの表示。

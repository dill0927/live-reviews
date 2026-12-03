# Cloudflare Workers Free の CPU 時間の実測

Type: prototype
Status: resolved
Blocked by: 03

## Question

「[ホスティングの決定](03-hosting-decision.md)」で選んだ Cloudflare Workers Free で、Next.js 16 のページが 1 リクエスト 10 ms の CPU 時間に収まるかを、実際にデプロイして測る。結果で、Cloudflare のまま進めるか OpenNext on AWS に切り替えるかを確定する。

- 最小の Next.js 16（最新の安定版）を `@opennextjs/cloudflare` で Free の Worker にデプロイする。ISR のキャッシュは R2、作り直しの順番待ちは Durable Objects（本番に近い構成）
- 測るもの（Workers のダッシュボードやログの CPU 時間）：
  1. ISR のページをキャッシュから返すとき
  2. ISR のページを作り直すとき（外部の API を呼んで一覧を描く、会場一覧に近いページ）
  3. `next/og` で OG 画像を作るとき
- あわせて確かめるもの：Worker のサイズの上限（Cloudflare 公式は 64 MiB、OpenNext のドキュメントは Free 3 MiB）、`wrangler.jsonc` でのカスタムドメインの作り方
- 判断：収まる → Cloudflare で確定。`next/og` だけ超える → OG 画像の作り方で対処（「OG 画像・sitemap・`generateMetadata`」で扱う）。ページの作り直しが超える → OpenNext on AWS に切り替え、ADR 0010 を改める

Cloudflare へのログイン（`wrangler login`）は人が行う。コードは `prototype/workers-cpu` ブランチに置き、develop にはマージしない。

## Resolution（2026-11-09）

### 結論

**Cloudflare Workers Free には収まらない**。ページの作り直しどころか、ISR のページをキャッシュから返すだけで 10 ms を超えた。ホスティングは「[ホスティングの決め直し](11-hosting-redecision.md)」で決め直す（あらかじめ決めていた「OpenNext on AWS に切り替える」は、そのまま採らずに選び直すことにした）。

### 測ったもの

Next.js 16.4.5・`@opennextjs/cloudflare` 1.20.16 の最小のアプリを、Free の Worker（`*.workers.dev`）にデプロイした。ISR のキャッシュは R2、作り直しの順番待ちは Durable Objects。CPU 時間は `wrangler tail --format json` の `cpuTime` で取った。

| ページ | 件数 | CPU 中央値 | 最小〜最大 | 10 ms 超え | CPU 超過で打ち切り（503） |
| --- | --- | --- | --- | --- | --- |
| 静的なページ | 20 | 10 ms | 4〜131 ms | 6 | 4 |
| ISR（キャッシュから返す・作り直す。外部 API の 500 件を一覧に描く） | 31 | 42 ms | 14〜441 ms | 31 | 0 |
| 毎回描く一覧（作り直し 1 回分の目安） | 20 | 110 ms | 33〜348 ms | 20 | 0 |
| `next/og`（英字） | 20 | 174 ms | 10〜851 ms | 17 | 4 |
| `next/og`（日本語） | 20 | 168 ms | 10〜693 ms | 17 | 6 |
| Durable Objects（順番待ち） | 6 | 1 ms | 0〜4 ms | 0 | 0 |

- Free は少しの超過を見逃すことがあるが、当てにできない。静的なページと OG 画像は打ち切られて 503 になった。利用者からは、ときどき表示されないサイトに見える。
- `/venues` へのリクエストが 1 件、10 分以上返らなかった（OpenNext の未解決の課題 #1464・#1350 と同じ症状の可能性。確かめてはいない）。

### あわせて分かったこと

- **Worker のサイズ**：圧縮前 7.0 MiB・gzip 後 1.8 MiB で、Free でもデプロイできた（上限の食い違いは、この大きさなら問題にならない）。
- **カスタムドメイン**：確かめていない。`sekirepo.com` の DNS はまだお名前.com にあり、Cloudflare への移行は「[DNS の移行と証明書の計画](../../backend-infra/issues/17-dns-and-certificates.md)」で縦切り 1 の最初に行うと決めただけだった。「ホスティングの調査」と ADR 0010 の「DNS がすでに Cloudflare にある」は誤りで、正しくは「Cloudflare に移すと決めてある」。
- **Cache Components は OpenNext の Cloudflare 版でまだ壊れる**：`cacheComponents: true` にすると、手元の Workers ランタイムで PPR の続きの描画が失敗し、一覧がブラウザでの描画に落ちた（HTML の一覧が 0 件）。同じ症状の未解決の課題が多い（#1369・#1349・#1450・#1455・#1464）。従来の書き方（`export const revalidate`）なら動いた。
- **`next/og` の既定のフォントは Workers で読み込めない**（500）。フォントを渡せば動く。日本語は使う文字だけを Google Fonts から取って渡せる。
- **R2 は、無料枠の中で使う場合でも、有効にするには支払い方法の登録が要る**。R2 は使った分だけ払う仕組みで、Workers 本体のように「超えたら止まる」ではない。代わりの Workers KV は Free の書き込みが 1 日 1,000 回までで、60 秒ごとの ISR には足りない。
- **新しい Cloudflare のアカウントには `workers.dev` のサブドメインがない**。ないと OpenNext のデプロイが R2 への書き込みで失敗する。ダッシュボードの Workers & Pages を開くと作られ、既定の名前はメールアドレスから作られる。`sekirepo.workers.dev` に変えた。
- Cloudflare のアカウント（`choko.mn0516@gmail.com`、Google でログイン）はこの試作で作った。支払い方法は登録済み。DNS の移行でもこのアカウントを使う。

### 書いたもの

- 試作：`prototype/workers-cpu` ブランチの `prototype/workers-cpu/`（README に手順と結果。develop にはマージしない）
- このチケット、新しいチケット「[ホスティングの決め直し](11-hosting-redecision.md)」
- 「[ホスティングの決定](03-hosting-decision.md)」と [ADR 0010](../../../docs/adr/0010-frontend-on-cloudflare-workers.md) に、取り消しを追記した
- 「ホスティングの決定」が書き足した補足（バックエンド＋インフラの「Terraform の構成」「DNS の移行と証明書の計画」、メタマップの CI/CD、「投稿直後の一覧への反映」）に、取り消しの注記を入れた

### 片付け

Worker と R2 のバケットは消した（2026-11-09）。アカウントと `sekirepo.workers.dev` は残した。

### 申し送り

- 「[ホスティングの決め直し](11-hosting-redecision.md)」へ：上の実測の値と、R2 の支払い方法・Cache Components の件。
- 「[ページと URL の一覧](04-pages-and-urls.md)」へ：Cache Components で書くか、従来の書き方（`export const revalidate`）で書くかは、載せ先で動くかに左右される。
- 「OG 画像・sitemap・`generateMetadata`」（Not yet specified）へ：`next/og` は CPU 時間を 170 ms 前後使う。日本語のフォントの渡し方。

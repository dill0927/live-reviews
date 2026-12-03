# Netlify Free の試作

Type: prototype
Status: resolved
Blocked by: 11

## Question

「[ホスティングの決め直し](11-hosting-redecision.md)」で条件付きで選んだ Netlify Free で、Next.js 16 のページが期待どおりに動くかを、実際にデプロイして確かめる。結果で載せ先を確定し、ADR 0011 を書く。

最小の Next.js 16（最新の安定版）を Netlify Free にデプロイする。「[Cloudflare Workers Free の CPU 時間の実測](10-workers-cpu-prototype.md)」の試作（`prototype/workers-cpu` ブランチ）のページを流用してよい。

確かめるもの：

1. **Cache Components**：`cacheComponents: true`・`'use cache'`・`cacheLife` で、外部 API の一覧（500 件）を ISR として描けるか（HTML に一覧が入るか。Cloudflare 版ではブラウザでの描画に落ちた）。
2. **オンデマンド再検証**：秘密の値を確かめる Route Handler から `revalidateTag` を呼んで、すぐ作り直されるか。
3. **`next/og`**：英字と日本語（使う文字だけを Google Fonts から取って渡す）で画像が返るか。
4. **日本からの速さ**：キャッシュから返すとき（CDN）と、作り直すとき（米国オハイオの関数）の応答時間。
5. **クレジット**：デプロイ 1 回とリクエストで、クレジットが実際にいくつ減るか（使用量の画面で見る）。
6. **dev のドメインとプロキシ**：
   - `develop` のブランチデプロイに、Netlify の DNS を使わずに独自のサブドメイン（`www-dev` のような）を付けられるか。
   - Cloudflare の DNS から向けるとき、プロキシをオフにすべきか（Netlify の推奨）。
   - `sekirepo.com` の DNS はまだお名前.com にあるので、実際に付けずにドキュメントで確かめるだけでもよい。

駄目だったときの行き先（「ホスティングの決め直し」で決めた）：

- Cache Components だけ駄目 → Netlify のまま、従来の書き方（`export const revalidate`）にする。
- `next/og` だけ駄目 → Netlify のまま。OG 画像の作り方は「OG 画像・sitemap・`generateMetadata`」で考える。
- ISR や `revalidateTag` が駄目 → OpenNext on AWS（Terraform）に切り替える。
- クレジットの減り方が想定より大きい → そのときに考える。

Netlify のアカウントの作成とログインは人が行う。コードは `prototype/netlify` ブランチに置き、develop にはマージしない。

## Resolution（2026-11-09）

### 結論

**フロントは Netlify Free で確定**（[ADR 0011](../../../docs/adr/0011-frontend-on-netlify-free.md)）。確かめた 6 つのうち、駄目だったのは「`develop` のブランチデプロイに `www-dev.sekirepo.com` を付ける」だけで、dev の URL は Netlify の URL（`develop--<サイト名>.netlify.app`）のままにした。

### 測ったもの

Next.js 16.4.5 の最小のアプリ（`cacheComponents: true`）を、Netlify CLI 27.16.2 で Free のサイト（`sekirepo-netlify-proto.netlify.app`）にデプロイした。

1. **Cache Components**：動いた。`'use cache'`・`cacheLife('minutes')`・`cacheTag` のページの HTML に一覧の 500 件が入った。`<Suspense>` の中で毎回描く PPR のページも動いた（Cloudflare 版で壊れた形）。
2. **オンデマンド再検証**：動いた。Route Handler で秘密の値を確かめ（なければ 401）、`revalidateTag('venues', { expire: 0 })` を呼ぶと、直後のリクエストで新しい一覧になった。
3. **`next/og`**：英字・日本語とも画像が返った。キャッシュはされず、毎回関数で作る（0.6〜0.8 秒）。
4. **日本からの速さ**（各 20 回。TLS の接続を除いた待ち時間）：

   | ページ | Edge に当たったか | 件数 | 中央値 | 最小〜最大 |
   | --- | --- | --- | --- | --- |
   | 静的なページ | 当たり | 16 | 0.075 s | 0.074〜0.177 s |
   | 静的なページ | 外れ | 4 | 0.99 s | 0.58〜1.18 s |
   | ISR の一覧 | 当たり | 5 | 0.076 s | 0.076〜0.161 s |
   | ISR の一覧 | 外れ | 15 | 0.79 s | 0.34〜1.95 s |
   | 毎回描く一覧（オハイオの関数） | ― | 20 | 0.64 s | 0.40〜2.58 s |
   | OG 画像（英字／日本語） | ― | 20／20 | 0.77 s／0.68 s | 0.59〜3.41 s |

   - 日本からはシンガポールの Edge につながった（TLS の接続までに約 0.15 秒）。
   - Edge に当たれば速いが、アクセスが少ないうちは外れが多い。外れると奥の共有キャッシュ（Netlify Durable）から取って 0.3〜2 秒かかる。**受け入れる**と決めた。ISR のページはキャッシュから返り、人によって違う部分はブラウザから API を直接呼ぶため。アクセスが増えれば当たる割合も上がる見込み。
5. **クレジット**：CLI の本番のデプロイ（`--prod`）1 回で **15**（Git 連携と同じ）。`--prod` なしの下書きのデプロイは **0**。リクエスト 171 件・関数・転送量で合わせて約 0.6。
6. **dev のドメインとプロキシ**（ドキュメントで確かめた。出典は試作の README）：
   - Cloudflare の DNS のままでは、ブランチデプロイに `www-dev` のような好きな名前は付けられない。ブランチのサブドメインは Netlify の DNS が前提。外部の DNS で使う方法は、名前が `develop.www.sekirepo.com` に固定され、証明書はフォーラムで Support に頼む。
   - Cloudflare のプロキシは**オフ**（DNS only）が Netlify の推奨。Cloudflare のキャッシュが残ってデプロイが反映されないことがあり、オンのままでは Netlify が証明書を出せない。

### 決めたこと

- **載せ先は Netlify Free で確定**。ADR 0011 を書いた。
- **書き方は Cache Components**（`'use cache'`・`cacheLife`・`cacheTag`）。従来の書き方（`export const revalidate`）への退避は要らない。
- **dev の URL は `develop--<サイト名>.netlify.app`**（`develop` のブランチデプロイ。独自のドメインは付けない）。
  - 理由：0 クレジットで、証明書も DNS の設定も要らない。`develop.www.sekirepo.com` は Support への依頼の手間があり、dev 用に 2 つ目のサイトを作る案は `develop` への反映のたびに 15 クレジットかかり、本番と同じ月 300 の枠を分け合うため。
  - 気をつける点：`sekirepo.com` と Cookie を共有できない。「[ブラウザでの認証](05-auth-in-browser.md)」で Cookie の共有に頼る方式を選ぶなら、決め直す。
  - サイトの名前（`<サイト名>`）は、サイトを作るときに決める（Netlify 全体で一意。空いていれば `sekirepo`）。
- **`www` は Cloudflare のプロキシをオフ**にする。`www-dev` のレコードは作らない。

### あわせて分かったこと

- **新しいアカウントでは、すべてのデプロイに「チームのメンバーだけ見られる」保護（`sso_login`）が既定で付く**。外からは 401 になり、Netlify のログインに転送される。本番のサイトを作ったら外す（試作では API の `updateSite` で `sso_login: false` にした。画面では Site configuration → Access & security → Visitor access）。
- `netlify env:set --secret` は環境（`--context`）を指定しないと使えない。
- Netlify のアカウント（`choko.mn0516@gmail.com`、チーム「mii's team」、Free）はこの試作で作った。

### 書いたもの

- 試作：`prototype/netlify` ブランチの `prototype/netlify/`（README に手順と結果。develop にはマージしない）
- [ADR 0011](../../../docs/adr/0011-frontend-on-netlify-free.md)
- このチケット、マップ
- 補足：「[ホスティングの決め直し](11-hosting-redecision.md)」「[ページと URL の一覧](04-pages-and-urls.md)」「[投稿直後の一覧への反映](06-post-and-revalidation.md)」「[CloudFront のキャッシュと CORS](07-cloudfront-cache-and-cors.md)」、バックエンド＋インフラの「Terraform の構成」「DNS の移行と証明書の計画」「Supabase の設定の分け方と Auth の設定」

### 片付け

試作のサイト `sekirepo-netlify-proto` は消した（2026-11-09）。Netlify のアカウントは本番で使うので残した。

### 申し送り

- 「[ページと URL の一覧](04-pages-and-urls.md)」へ：Cache Components で書く。
- 「[投稿直後の一覧への反映](06-post-and-revalidation.md)」へ：Route Handler ＋ `revalidateTag(tag, { expire: 0 })` が Netlify で効いた。
- 「[CloudFront のキャッシュと CORS](07-cloudfront-cache-and-cors.md)」へ：dev のオリジンは `https://develop--<サイト名>.netlify.app`。
- 「OG 画像・sitemap・`generateMetadata`」（Not yet specified）へ：`next/og` は Netlify で動くが、毎回関数で作る（0.6〜0.8 秒）。キャッシュのさせ方を考える。
- 「環境変数と dev/prod の切り替え」（Not yet specified）へ：dev のフロントの URL は `develop--<サイト名>.netlify.app`。
- CI/CD のマップへ：CLI の `--prod` も 15 クレジット。下書きのデプロイは 0。

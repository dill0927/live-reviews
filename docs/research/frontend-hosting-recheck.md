# フロントのホスティング先の再調査（Netlify・OpenNext on AWS・SST・Cloudflare Workers Paid・Vercel Hobby・Cloud Run）

- 調査日: 2026-11-09
- 前提: `docs/research/frontend-hosting.md`（Vercel・Amplify・OpenNext on AWS・Cloudflare Workers）と `docs/research/nextjs-caching.md` の続き。そちらに書いたことは繰り返さない。Next.js 16.4.5（App Router）。ほしいもの: 固定費なし、将来の広告（AdSense）のため商用利用が可能、ISR（60 秒）とオンデマンド再検証（Route Handler からの `revalidateTag`）、`next/og`、できれば Cache Components（`cacheComponents: true`・`'use cache'`・`cacheLife`・`cacheTag`）。Cloudflare Workers Free は実測で CPU 10 ms を超え、`@opennextjs/cloudflare` は Cache Components で PPR の resume が壊れることを確認済み
- 根拠: 一次情報（各サービスの公式ドキュメント・料金ページ・規約・公式ブログ、GitHub の公式リポジトリ（Issue・リリース・ソース）、npm レジストリ）。ページに更新日があるものはそれを書き、ないものは閲覧日（2026-11-09）を確認日とする。確かめられなかったことは「**未確認**」と書いた

## 要約

1. **Netlify Free**: 月 300 クレジットの**ハードリミット**。使い切ると**課金ではなく全サイトが停止**（"Site not available"）。**商用利用は Free でも可**（公式ブログ）。ただし広告に触れた記述はなく、プランの契約書（Self-Serve Agreement）の本文は読めなかった（**広告の可否の明文は未確認**）。公式の対応表で **ISR・Cache Components ともに "Full Support"**、タグ・パスの再検証にも対応。ブランチデプロイ・デプロイプレビューは**クレジットを消費しない**。弱点は **本番デプロイ 1 回 15 クレジット**（月 20 回で枠を使い切る）と、関数のリージョンが既定で米国オハイオで **Free では変えられない**こと。
2. **OpenNext on AWS**: `'use cache'`（Composable Caching）は公式の機能一覧にあり、`revalidateTag` が `'use cache'` を無効化しない不具合（#1180）は 2026-08 に修正済み。一方、**`cacheComponents: true`（PPR の resume を含む）への対応を明言した記述はない**。e2e テストの PPR・`use cache` は Next.js 15 canary の `dynamicIO` 時代のまま。Cloudflare 版の「`use cache` のある経路で PPR の穴が resume しない」不具合（cloudflare #1369、未解決）は共有の `@opennextjs/aws` のコードを指しているが、**AWS でも起きるかは未確認**。Terraform モジュールは引き続き v4 対応が不明。
3. **SST v3（`sst.aws.Nextjs`）**: MIT ライセンスの CLI だけで動き、状態は自分の AWS アカウントの S3 に置く（有料サービス不要）。**既定の OpenNext は 3.9.14（2026-01 公開）で古い**。`openNextVersion` で 4.1.15 に固定できるが、SST がまだ v4 前提で書かれていない点は**未確認**。リリースは 2026-07 以降 10 月に 1 回だけで、**更新はかなり減っている**（停止の告知は見当たらない）。Cache Components は OpenNext 次第で、SST 側に記述なし。
4. **Cloudflare Workers Paid**: **使いすぎを止める上限（spend cap）はない**。予算アラートは "informational only. They do not pause or cap usage."。代わりに Worker ごとに CPU 時間の上限（`limits.cpu_ms`）を決められる（既定 30 秒、最大 5 分）。
5. **Vercel Hobby**: Next.js 16 の Cache Components を Vercel の公式ドキュメントが説明していて、プランで制限する記述はない。**AdSense を載せると商用**（2026-09-14 更新の Fair Use Guidelines で再確認）。
6. **Cloud Run（`next start` のスタンドアロン、最大 1 インスタンス、ゼロまで縮小）**: リクエスト課金の無料枠は月 18 万 vCPU 秒・36 万 GiB 秒・200 万リクエスト（東京も対象の Tier 1）。**超えたら課金**（予算は上限にならない）。Next.js の公式は「1 インスタンスの `next start` で ISR も Cache Components も動く」と書く。ただし **Cloud Run のディスクはメモリ上で、インスタンスが止まると消える**ので、ゼロまで縮小するたびに ISR の再生成結果と `'use cache'` の中身が消える（ビルド時の内容に戻る）。

---

## 1. Netlify Free

### 1.1 料金とクレジット

- 料金ページ: "Free — $0 forever"、"300 credit limit"。Personal は月 $9、Pro は月 $20（出典: https://www.netlify.com/pricing/ ）。
- クレジットの消費（出典: https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/ 、Last updated: Oct 30, 2026）:

| 項目 | 単位 | クレジット |
| --- | --- | --- |
| Production Deployments | 1 回 | 15 |
| Functions compute | 1 GB-hour | 10 |
| Web Requests | 1 万リクエスト | 2 |
| Web Bandwidth | 1 GB | 20 |
| Form Submissions | 無制限 | Free |

- 300 クレジットだけで換算すると、本番デプロイだけなら月 20 回、転送量だけなら 15 GB、リクエストだけなら 150 万、関数だけなら 30 GB-hour（既定の 1024 MB で 30 時間分）。実際はこれらの合計で 300 になる（計算は筆者）。
- 同じページの "Non-metered functionality" に "Deploy previews for experimenting and previewing changes"・"Branch deploys for longer-term testing or maintaining different versions of your project"・"Failed deploys"。**プレビューとブランチデプロイはクレジットを使わない**。

### 1.2 超えたとき

- "300 credits/month with credit hard limit"、"You'll never be charged for the Free plan."（出典: 上の料金プランのページ）
- "Once your credit balance is completely used up, all of your web projects (sites/apps) are paused and visitors to your web projects will find a `Site not available` page at each of your web project's URLs."、クレジットは "reset at the start of each cycle"（出典: https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/ 、Last updated: Aug 12, 2026）。
- **課金はされず、月が変わるまで全サイトが止まる**。リセット時に自動で再開するかは同ページに明記がない（**未確認**）。

### 1.3 商用利用・広告

- 公式ブログ "Introducing Netlify's Free plan"（2024-11-12）: "On the Free plan, you can deploy commercial projects, personal sites, or other creative explorations you want to share on the web."（出典: https://www.netlify.com/blog/introducing-netlify-free-plan/ ）
- Website Terms of Use（October 14, 2026）にはプランごとの非商用の制限はなく、サービスは "governed exclusively by the Self-Serve Subscription Agreement" とある（出典: https://www.netlify.com/legal/terms-of-use/ ）。その契約書は PDF で、本文を取り出せなかった（**未確認**）。
- **広告（AdSense）について触れた一次情報は見つからなかった（未確認）**。Vercel のように広告を商用の例として挙げる記述も見当たらない。

### 1.4 Next.js の対応

出典: https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/ （Last updated: Feb 4, 2026）

- 中身は OpenNext の Netlify 版（`@netlify/plugin-nextjs`、リポジトリ `opennextjs/opennextjs-netlify`）。"We actively maintain the adapter to support all Next.js versions starting from version 13.5."、"We verify compatibility with every new stable version of Next.js."
- 対応表: "Incremental Static Regeneration (ISR) | ✓ | Full Support"、"**Cache Components | ✓ | Full Support**"、Middleware は "Implemented automatically via Edge Functions."
- 再検証: "both the App Router and Pages Router support on-demand and time-based revalidation"、アダプターは "handles tag-based and path-based revalidation."
- 制限: Edge runtime の SSR は関数のリージョンで Node.js として動く、`public` の静的ファイルへの rewrite は不可、Node.js ミドルウェアでファイルシステムが使えない、など。
- 最新版は v5.16.6（2026-11-03、Next.js 16.4.5 と同じ日）。直近の修正に "regenerate tag-stale pages during cdn background revalidation"（v5.16.4）など、タグの再検証まわりが続いている（出典: https://github.com/opennextjs/opennextjs-netlify/releases ）。テスト用の fixture に `next-16-tag-revalidation`・`use-cache`・`ppr` がある（出典: https://github.com/opennextjs/opennextjs-netlify/tree/main/tests/fixtures ）。
- Cache Components の未解決 Issue: #3117「`console.*` を呼ぶと next-prerender-current-time のエラー」（2025-09）、#3090「`x-nextjs-postponed` ヘッダーが付く」（2025-09）。
- **16.4.5 で検証済みと明記した記述はない（未確認）**。**`next/og` も公式の対応表に載っていない（未確認）**。関数は Node.js で動くので動く見込みだが、実際に試すのが確実。

### 1.5 関数の上限

出典: https://docs.netlify.com/build/functions/configuration/ （Last updated: Sep 17, 2026）

- 同期関数 "60 seconds"（変更不可）、メモリ 1024 MB、バッファ応答 6 MB・ストリーム応答 20 MB。**CPU 時間の上限の記述はない**（Cloudflare の 10 ms のような制限はない）。
- リージョンの既定は "`cmh` (US East, Ohio)"。変更は "on all Pro and Enterprise plans" だけ。**Free では日本の近くに関数を置けない**ので、キャッシュに当たらない SSR は往復が長くなる。

### 1.6 Cloudflare DNS でのカスタムドメイン

- `www` は Cloudflare 側に CNAME（`<サイト名>.netlify.app` へ）を作る。apex は ALIAS・ANAME・CNAME のフラット化で `apex-loadbalancer.netlify.com` へ、または A レコード `75.2.60.5`。公式は外部 DNS では主ドメインをサブドメインにするよう勧める（出典: https://docs.netlify.com/manage/domains/configure-domains/configure-external-dns/ 、Last updated: Oct 28, 2025）。
- Cloudflare のプロキシ（オレンジの雲）を使うかについてはページに記述がない（**未確認**）。

## 2. OpenNext on AWS（`@opennextjs/aws`）と Cache Components

- 最新版 4.1.15（2026-11-03）。peerDependencies は `"next": ">=15.5.29 <16 || >=16.4.5"`（出典: https://registry.npmjs.org/@opennextjs/aws ）。
- 公式ドキュメントの機能一覧: "OpenNext aims to support all Next.js 15 features." の下に "Composable Caching (`'use cache'`)"。**Cache Components・PPR・Next.js 16 の記述はない**（出典: https://opennext.js.org/aws ）。
- Issue（出典: https://github.com/opennextjs/opennextjs-aws/issues ）:
  - 修正済み: #1180「`revalidateTag()` が `'use cache'`＋`cacheTag` の中身を無効化しない」（2026-08-25 閉）、#1190「`cacheComponents` で不完全なキャッシュを読んで落ちる」（2026-06 閉）、#1212「Next 16 でセグメントのプリフェッチが無限ループ」（2026-09 閉）、#1330「Next.js 16.4 以降の `revalidateTag(tag, "max")`」（2026-10-30 閉）。4.1.15 にも "use a hash of the composable cache key as storage key" という修正がある。
  - 未解決: #1286「デプロイ後の `'use cache'` のふるまい」（返信は「ソースを読んだ分析で、AWS 上で試したものではない」と断っている）、#1232「Next 16.3 の 404 でファイルシステムのキャッシュが作られる」、#1237・#1239（Turbopack＋Next 16）。
- e2e テストの `examples/experimental` は `next` 15.4.0-canary.14 で `experimental: { ppr: "incremental", dynamicIO: true }`。テストは `ppr.test.ts`・`use-cache.test.ts`。**Next.js 16 の `cacheComponents: true` でのテストは見つからなかった**（出典: https://github.com/opennextjs/opennextjs-aws/tree/main/examples/experimental ）。
- Cloudflare 版の #1369「PPR holes never resume with cached shells」（未解決）は、報告者が原因の場所として `@opennextjs/aws/dist/adapters/cache.js` を挙げている。`'use cache'` のない経路は正しく resume するとのこと。**AWS 版でも起きるかは未確認**（出典: https://github.com/opennextjs/opennextjs-cloudflare/issues/1369 ）。
- **結論: `'use cache'` と `revalidateTag` は直されてきているが、`cacheComponents: true` の PPR の resume が AWS で動くかは、公式に書かれておらず未確認。試すなら実際に動かして確かめる必要がある**。
- SST 以外のデプロイ: 公式は "The easiest way to deploy OpenNext to AWS is with SST." で、Terraform モジュール 2 つは "Many of these are no longer maintained, so newer versions of OpenNext may not be supported." の注記付き（出典: https://opennext.js.org/aws/get_started ）。`RJPearson94/terraform-aws-open-next` は README で "v1 … v2 and v3" までで、**v4 対応は今回も未確認**（前回と同じ）。
- コールドスタート: Lambda の公式は "Cold starts typically occur in under 1% of invocations. The duration of a cold start varies from under 100 ms to over 1 second."、さらに "cold starts are typically more common in development and test functions"（呼ばれる回数が少ないため）（出典: https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html ）。アクセスの少ない個人のサービスは後者に近い。OpenNext には定期的に呼んで温めておく warmer 関数がある（"useful to avoid cold starts"、出典: https://opennext.js.org/aws/inner_workings/components/warmer ）。

## 3. SST v3（`sst.aws.Nextjs`）

- **作るもの**: S3（静的ファイル）、CloudFront（配信）、Lambda（サーバー・画像最適化・再検証・再検証の初期投入）、SQS（ISR の再検証キュー）、DynamoDB（タグの記録）、CloudFront Functions（出典: https://sst.dev/docs/component/aws/nextjs/ ）。
- **OpenNext の版**: `openNextVersion` で固定できる。既定は Next.js から自動で選び "For Next.js 15+, it uses `3.9.14`"（ソースの `DEFAULT_OPEN_NEXT_VERSION = "3.9.14"`、出典: https://github.com/anomalyco/sst/blob/dev/platform/src/components/aws/nextjs.ts ）。3.9.14 は 2026-01-28 公開で、peerDependencies は `^16.1.5` まで（npm）。今の 4.1.15 を指定して SST の作るインフラとかみ合うかは、SST のドキュメントに記述がない（**未確認**）。
- **Next.js 16 の状況**: SST の未解決 Issue に #6969「Next 16 の事前レンダリングのルートで RSC プリフェッチが無限ループ」（2026-08）、#6867「Next.js 16.2.6 で画像最適化が壊れる」（2026-05）（出典: https://github.com/sst/sst/issues ）。**Cache Components・PPR の記述は SST のドキュメントにない**。OpenNext の対応状況（2 章）をそのまま引き継ぐと考えられる。
- **状態の置き場所**: ローカルで作った状態を、自分のアカウントの S3（`sst-state-<hash>`）にバックアップする。暗号化の鍵は SSM パラメーター `/sst/passphrase/<app>/<stage>`。ブートストラップで S3（`sst-asset-<hash>`）・ECR（`sst-asset`）・SSM・AppSync Events API（`sst dev` のライブ用）も作る。アプリを消しても状態とブートストラップは残る（出典: https://sst.dev/docs/state/ ）。これらの料金は書かれていない（**未確認**。中身はわずかなので S3 の保存料程度と見込むが、AppSync Events は使わなければ課金されないかを含めて確かめていない）。
- **有料サービス**: 状態の説明は CLI とクラウドだけで完結し、SST Console などの有料サービスは不要と読める。ライセンスは MIT（出典: https://github.com/sst/sst ）。
- **Terraform との共存**: SST は "Do not import resources that are being managed by another team or a different IaC tool." と書き、別のツールの資源は「参照」を勧める。参照は Pulumi の `aws.s3.BucketV2.get` のような静的 `get`、値は `sst.Linkable` で包んで `link` すると実行時に読める（出典: https://sst.dev/docs/import-resources/ 、 https://sst.dev/docs/reference-resources/ ）。API の URL のような文字列なら、Terraform で SSM パラメーターに書き、SST 側で読むか環境変数で渡す形になる（具体の手順は**未確認**）。
- **Cloudflare DNS**: `domain: { name, dns: sst.cloudflare.dns() }`。"used to create DNS records to manage domains hosted on Cloudflare DNS"、使うには Cloudflare プロバイダーを足す（`sst add cloudflare`）（出典: https://sst.dev/docs/component/cloudflare/dns/ ）。ACM 証明書の DNS 検証まで自動かはページに記述がない（**未確認**）。DNS を Terraform（`infrastructure/dns/`）で管理しているので、同じゾーンを 2 つのツールが触ることになる。避けるなら `dns: false` にして証明書（`cert`）を渡し、レコードは Terraform で作る（`domain` の説明 "set `dns: false` and pass a `cert`"）。
- **メンテナンスの状況**: リポジトリは `anomalyco/sst`。リリースは v4.15.1・v4.15.2（2026-05-29）、v4.16.0（06-24）、v4.17.0（06-26）、v4.17.1（07-12）、**v4.17.2（10-08）の後は出ていない**。7 月以降の `dev` ブランチのコミットは 10-08 の 1 件だけ（出典: https://api.github.com/repos/anomalyco/sst/releases 、 https://api.github.com/repos/anomalyco/sst/commits ）。README にメンテナンス縮小の告知はない。**開発の勢いは落ちていると言えるが、方針の公式発表は見つからなかった（未確認）**。

## 4. Cloudflare Workers Paid

- 月 $5 の最低料金、月 1,000 万リクエスト・3,000 万 CPU ミリ秒込み、超過は 100 万リクエストごと $0.30・100 万 CPU ミリ秒ごと $0.02（出典: https://developers.cloudflare.com/workers/platform/pricing/ 、Last updated: Oct 2, 2026）。
- **使いすぎで止める仕組みはない**。料金ページに spend cap の記述はなく、予算アラートは "Budget alerts are informational only. They do not pause or cap usage."（出典: https://developers.cloudflare.com/billing/manage/budget-alerts/ 、May 29, 2026）。
- 代わりの備え: "To prevent accidental runaway bills or denial-of-wallet attacks, configure the maximum amount of CPU time that can be used per invocation"（料金ページ）。
- 1 リクエストの CPU 時間: Free "10 ms"、Paid "5 min (default: 30 seconds)"。Wrangler の `limits.cpu_ms` かダッシュボードで変える（出典: https://developers.cloudflare.com/workers/platform/limits/ 、Oct 29, 2026）。

## 5. Vercel Hobby（再確認）

- Cache Components: Next.js on Vercel のページ（2026-09-08 更新）が "As of Next.js 16, PPR is no longer experimental. It is built into the Cache Components model" と `cacheComponents: true` の例を載せ、"the static shell is served with Incremental Static Regeneration (ISR), while Vercel Functions renders the dynamic holes" と説明する。プランで制限する記述はない（出典: https://vercel.com/docs/frameworks/full-stack/nextjs ）。
- 広告: Fair Use Guidelines（2026-09-14 更新）は今も "Hobby teams are restricted to non-commercial personal use only." で、例に "The inclusion of advertisements, including but not limited to online advertising platforms like Google AdSense"（出典: https://vercel.com/docs/limits/fair-use-guidelines ）。**AdSense を載せたら Pro（月 $20）**。前回の調査から変わっていない。

## 6. Google Cloud Run（`next start`、最大 1 インスタンス、ゼロまで縮小）

- 無料枠（リクエスト課金）: "CPU - First 180,000 vCPU-seconds free per month"、"RAM - First 360,000 GiB-seconds free per month"、"Requests - 2 million requests free per month"。"The free tier usage is aggregated across projects by billing account and resets every month; you are billed only for usage past the free tier."。東京（asia-northeast1）は Tier 1（出典: https://cloud.google.com/run/pricing ）。
- **超えたら課金**。予算は "Setting an alerts-only budget doesn't automatically cap Google Cloud or Google Maps Platform usage or spending."。止めたいなら、Pub/Sub の通知で "programmatically disabling Cloud Billing on a project" を自分で組む（出典: https://docs.cloud.google.com/billing/docs/how-to/budgets ）。
- 商用利用: Cloud Run に非商用の制限は見当たらない（Google Cloud の通常の有料サービスで、無料枠は割引として適用される）。規約の条文までは読んでいない（**未確認**）。
- ISR・Cache Components: Next.js の公式（2026-10-15 更新）は "This works automatically for a single self-hosted `next start` instance with persistent local disk."、"Cache Components works by default with Next.js and is not a CDN-only feature. This includes deployment as a Node.js server (through `next start`) and when used with a Docker container." 一方で "On ephemeral compute platforms (common serverless setups), local disk is often non-persistent or unavailable, so this cache is effectively short-lived and per-instance."（出典: https://nextjs.org/docs/app/guides/self-hosting ）。
- Cloud Run のディスク: "It is an in-memory file system, so writing to it uses the instance's memory."、"Data written to the file system doesn't persist when the instance stops."。使われていないインスタンスは "won't be kept idle for longer than 15 minutes"（出典: https://docs.cloud.google.com/run/docs/container-contract ）。
- つまり**最大 1 インスタンスなら `revalidateTag` はそのまま効く**が、**ゼロまで縮小するたびに再生成したページと `'use cache'` の中身が消える**。起動直後はビルド時の内容から始まる（イメージに入っている分）ので、古い内容が一瞬出たり作り直しが走ったりする。具体的にどう見えるかは**未確認**。消えないようにするには、`cacheHandler`・`cacheHandlers` で外部ストア（Redis・S3 など）に置く必要がある。
- コールドスタート: 秒単位の数字は公式にない（**未確認**）。対策として、起動時の CPU を増やす Startup CPU Boost（起動中と起動後 10 秒、その分は課金）、`node` を直接起動する、依存を遅延読み込みする、が公式に挙がっている。最小インスタンス数を 1 にすればなくなるが、料金ページに "idle billable time for instances kept warm using minimum instances" とあり、待機中も課金されて固定費になる（出典: https://cloud.google.com/run/pricing 、 https://docs.cloud.google.com/run/docs/configuring/services/cpu 、 https://docs.cloud.google.com/run/docs/tips/nodejs ）。

## 7. Netlify の契約書と利用規定（2026-11-09 追記）

1.3 で読めなかった契約書（PDF）を、手元でテキストにして読んだ。

- 契約書: Self-Serve Subscription Agreement（"Last Updated: November 4, 2026"、出典: https://www.netlify.com/legal/self-serve-subscription-agreement/ の PDF）。
  - 2.5 Restrictions and Acceptable Use の禁止事項は、サービスの再販（"resell, sublicense, or otherwise make the Services available to third parties as a standalone service"）、サービスの妨害、違法・権利侵害の内容、マルウェアの 4 つ。**広告・商用利用・非商用の制限の記述はない**。
  - 4.1: "Customer will not be charged for use on the Free Usage Tier, and Netlify may pause the affected Services if that use exceeds the capacity included in the Free Usage Tier."（**超えたら課金ではなく止まる**ことを契約書でも確認）
  - 5.1 Free Usage Tier: "Netlify may suspend, disable, or remove any site or application on the Free Usage Tier at any time, with or without notice, for any reason or no reason ... Where practical, Netlify will try to give advance notice before removing a site or application." と、"Netlify makes no service level commitments for it."（**Free は予告なしに止められうる。稼働の保証もない**）
- 利用規定: Acceptable Use Policy（"Last updated: November 4, 2026"、出典: https://www.netlify.com/legal/acceptable-use-policy/ ）。広告・アフィリエイト・商用利用には触れていない。禁止はスパム、サイトの配信と関係のない使い方（ファイル置き場・動画配信・暗号資産のマイニングなど）、過大な負荷、スクレイピング、なりすまし、詐欺、違法な内容など。
- **結論**: 契約書と利用規定のどちらにも、広告（AdSense）を禁じる記述はない。1.3 の公式ブログ（Free でも商用可）と合わせて、**Free のまま広告を載せられる**と読める（法的な助言ではなく、条文を読んだ範囲の判断）。

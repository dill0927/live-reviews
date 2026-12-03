# フロント（Next.js）のホスティング先（Vercel・Amplify Hosting・OpenNext on AWS・Cloudflare Workers）調査

- 調査日: 2026-11-04
- 前提構成: Next.js のフロントを `www.sekirepo.com`（prod）に置き、develop ブランチを dev として使う。DNS は Cloudflare に移すと決めてある（`infrastructure/dns/` を Terraform で管理。トークンは「`sekirepo.com` の DNS の編集だけ」。2026-11-09 追記：調査時点ではまだお名前.com にあり、移行は縦切り 1 の最初に行う）。API は `api.sekirepo.com`（API Gateway＋CloudFront）、画像は `img.sekirepo.com`（CloudFront）。公開ページは Server Components＋ISR（目安 60 秒）で作り、投稿直後の反映のためにオンデマンド再検証を使う可能性がある（`.scratch/seki-repo-replace/issues/11-frontend-data-fetching.md`）。OG 画像は `next/og` で作る。今の `frontend/package.json` は `next` 15.2.1。アクセスは月に小さい（個人のサービス）。広告・アフィリエイトは今は載せないが、将来の選択肢として残したい。固定費は避けたい。AWS アカウントは 2024-12-06 作成の従来型で、12 か月の無料枠は 2025-12 に終わり、使えるのは Always Free の枠だけ（`.scratch/seki-repo-replace/issues/01-aws-account-free-tier.md`）
- 根拠: 一次情報（各サービスの公式ドキュメント・料金ページ・利用規約、OpenNext の公式 GitHub リポジトリ（README・リリースノート・e2e テスト）と公式ドキュメントのソース（`opennextjs/docs`）、npm レジストリの公開日時、Terraform Registry の API）。ページに更新日の表記があるものはその日付を、ないものは閲覧日（2026-11-04）を確認日とする。料金と上限は、ページの英語の表記をそのまま引用した。確認できなかった点は「未確認」と書いた
- 調査日時点の Next.js の最新版: 16.4.5（2026-11-03 18:38 UTC 公開、セキュリティ修正）。15 系は 15.5.29（同日、`backport` タグ）（出典: https://registry.npmjs.org/next 、 https://github.com/vercel/next.js/releases/tag/v16.4.5 ）

## この文書で使う言葉

- **ホスティング先**: 作ったサイトを置いて、インターネットから見られるようにするサービス。
- **SSR（サーバーサイドレンダリング）**: リクエストのたびにサーバー側で HTML を作る方式。Next.js の Server Components もサーバーで動くので、サーバー（関数）を動かせるホスティング先が必要になる。
- **ISR（Incremental Static Regeneration）**: 一度作ったページをキャッシュ（保存）しておき、決めた秒数がたったら裏で作り直す仕組み。訪問者には保存済みのページをすぐ返す。
- **オンデマンド再検証**: 秒数を待たず、`revalidatePath` / `revalidateTag` を呼んだときにキャッシュを作り直す仕組み。「投稿した直後に一覧へ出す」のに使う。
- **ミドルウェア**: リクエストがページに届く前に動くコード（リダイレクトや認証の確認など）。Next.js 16 では `proxy.ts` という名前にもなっている。
- **`next/og`**: JSX から OG 画像（X などでリンクを貼ったときに出る画像）を PNG で作る Next.js の機能。中身は `@vercel/og`。
- **CDN**: 世界中のサーバーにファイルのコピーを置いて、近い場所から返す配信網。CloudFront や Vercel CDN、Cloudflare がこれに当たる。
- **プレビューデプロイ**: main 以外のブランチや PR を、本番とは別の URL に自動で公開する仕組み。
- **アダプター**: Next.js のビルド結果を、各サービスで動く形に変換する道具。OpenNext はその一つ（オープンソース）。
- **Always Free**: AWS で、アカウントの作成時期に関係なく毎月ずっと無料になる枠。

## 要約

1. **Vercel Hobby は $0 で、超えると課金ではなく止まる**（"you will have to wait until 30 days have passed"）。ただし規約で**非商用の個人利用に限られ**、Fair Use Guidelines の「商用利用」の例に **"The inclusion of advertisements, including but not limited to online advertising platforms like Google AdSense"** がある。つまり**広告を 1 つでも載せたら Pro（月 $20 の固定費）が必要**。アフィリエイトは **"Affiliate linking is the primary purpose of the site"** のときだけ例に挙がっていて、座席レポのサイトに少し混ぜる程度がどう扱われるかは書かれていない（迷ったらサポートに聞くよう書かれている）。寄付は商用に当たらない。Next.js の対応は 4 つの中で最も早く、完全（Next.js の公式の「Verified Adapters」は Vercel と Bun だけ）。
2. **Amplify Hosting は固定費なしの従量課金**だが、このアカウントは 12 か月の無料枠が終わっているので**最初の 1 分・1 GB から課金**される（金額は小さい）。**Next.js は 15 までしか公式に対応しておらず、オンデマンド ISR・ストリーミング・Edge のミドルウェアは「Unsupported」**。Next.js 16 に上げたり、投稿直後の反映にオンデマンド再検証を使ったりする方針とぶつかる。
3. **OpenNext を AWS に自分で載せる**のは、Lambda・CloudFront・SQS の Always Free に収まるので**ほぼ $0、固定費なし**。OpenNext は Next.js 16.4.5 の公開の約 2 時間後に追従した。一方で、S3・CloudFront・Lambda 3 つ・SQS・DynamoDB・IAM を **Terraform で全部自分で書く**ことになり、公式は SST を勧めていて、Terraform のモジュールは「コミュニティ製で、古いものが多い」と注記されている。ブランチごとのプレビューは自分で作る必要がある。
4. **Cloudflare Workers（OpenNext の Cloudflare 版）は Free プランなら $0**。超えると**課金ではなく止まる**（1 日 10 万リクエストを超えると Error 1027）。規約に非商用の制限はない。**DNS がもう Cloudflare にあるので、カスタムドメインは Worker に足すだけ**（DNS レコードと証明書を自動で作る）。ISR とオンデマンド再検証は R2・Durable Objects・D1 で動く（どれも Free の枠がある）。弱点は **Free の CPU 時間が 1 リクエスト 10 ms** で、Cloudflare 自身が「SSR などは 10〜20 ms 使うことが多い」と書いている点。足りなければ Paid（月 $5 の最低料金＝固定費）になる。
5. **Terraform との相性**: Vercel（`vercel/vercel` v5.24.1）、Amplify（AWS プロバイダーの `aws_amplify_*`）、Cloudflare（`cloudflare` v5.28.1 の `cloudflare_worker*`）は、どれもプロジェクト・ドメインを Terraform で書ける。コードのデプロイは、Vercel と Amplify は Git の push、Cloudflare は Wrangler（Cloudflare の CLI）、自前の AWS は Terraform か CLI になる。

---

## 1. Vercel（Hobby / Pro）

### 1.1 料金と無料枠

Hobby の料金ページの表記（出典: https://vercel.com/pricing ）:

| 項目 | Hobby（$0/mo） | Pro（$20/mo） |
| --- | --- | --- |
| Fast Data Transfer（CDN から訪問者への転送量） | "100 GB / month included" | "Included in Flat Rate CDN" |
| CDN Requests | "1M / month included" | "Included in Flat Rate CDN" |
| Function Invocations（関数の呼び出し回数） | "1M / month included" | "Starting at $0.60 per 1M" |
| ISR Reads | "1M / month included" | "Starting at $0.40 per 1M" |
| ISR Writes | "200k / month included" | "Starting at $4 per 1M" |

Hobby のドキュメントの表では、ほかに "Active CPU: 4 CPU-hrs"、"Fast Origin Transfer: First 10 GB"、"Image Transformations: First 5,000" など（出典: https://vercel.com/docs/plans/hobby 、2026-09-14 更新）。

- **Hobby で超えたとき**: 料金ページの FAQ に "If you have a free Hobby account, you are limited to the usage caps and cannot purchase additional usage."。ドキュメントには "In most cases, if you exceed your usage limits on the Hobby plan, you will have to wait until 30 days have passed before you can use the feature again." とある。**課金はされず、止まる**（出典: https://vercel.com/pricing 、 https://vercel.com/docs/plans/hobby ）。
- **Pro**: "$20/month Pro platform fee"（1 席と "$20/month in usage credit" を含む）。CDN は Flat Rate CDN（定額の CDN）の一番下の段が無料で付き、"a capacity of 1 million CDN requests and 1 TB of data transfer each month"（出典: https://vercel.com/docs/plans/pro-plan 、2026-09-15 更新、 https://vercel.com/docs/pricing/flat-rate-cdn ）。
- **Pro で超えたとき**: クレジットを使い切ると従量課金になる。新しいチームには使いすぎの通知が既定で付く（"By default, Vercel enables spend management notifications for new customers at a spend amount of $200 per billing cycle."）。金額に達したら本番を止める設定（Pause Production Deployments）もあるが、確認は数分おきなので "projects can keep serving traffic and accruing usage for several minutes after you cross the spend amount"（出典: https://vercel.com/docs/plans/pro-plan 、 https://vercel.com/docs/spend-management 、2026-09-18 更新）。
- **固定費**: Hobby はなし。Pro は月 $20。

### 1.2 商用利用の条件（Hobby）

- 利用規約（Last Updated October 19, 2026）の 4 節: "You shall only use the Services under a Hobby plan for your personal or non-commercial use."（出典: https://vercel.com/legal/terms ）
- Fair Use Guidelines（2026-09-14 更新）の「Commercial usage」（出典: https://vercel.com/docs/limits/fair-use-guidelines ）:
  - "**Hobby teams** are restricted to non-commercial personal use only. All commercial usage of the platform requires either a Pro or Enterprise plan."
  - 商用利用の定義: "any Deployment that is used for the purpose of financial gain of **anyone** involved in **any part of the production** of the project"
  - 例（"include, but are not limited to"）:
    - "Any method of requesting or processing payment from visitors of the site"
    - "Advertising the sale of a product or service"
    - "Receiving payment to create, update, or host the site"
    - "Affiliate linking is the primary purpose of the site"
    - "The inclusion of advertisements, including but not limited to online advertising platforms like Google AdSense"
  - "Asking for Donations **does not** fall under commercial usage."
  - "If you are unsure whether or not your site would be defined as commercial usage, please contact the Vercel Support team."
- **このサービスに当てはめると**:
  - **広告（AdSense など）を載せたら商用**。Pro に上げる必要がある（月 $20 の固定費）。
  - **アフィリエイト**は「サイトの主な目的がアフィリエイトのリンク」の場合だけが例に挙がっている。座席レポの中にチケット販売や書籍のリンクを少し混ぜる程度が当たるかは、ページには書かれていない（**未確認**。サポートに聞くよう案内されている）。ただし定義そのもの（"financial gain of anyone"）は広く、例は "not limited to" なので、収入を得る目的のリンクは商用と見なされうる。
  - 寄付の呼びかけは商用ではない。

### 1.3 Next.js の機能への対応と追従の速さ

- Next.js の公式ドキュメントの「Verified Adapters」（Next.js の互換テストを全部通し、Next.js の GitHub の組織に置かれたアダプター）は **Vercel と Bun だけ**。"The Next.js team coordinates testing with these platforms before major releases."（出典: https://nextjs.org/docs/app/getting-started/deploying 、2026-08-06 更新）
- ISR は "available on all plans"。時間ベースとオンデマンドの両方。再検証すると "all caches across all regions update within 300ms"（出典: https://vercel.com/docs/incremental-static-regeneration 、2026-08-28 更新）。
- `next/og`・ミドルウェア・画像最適化・ストリーミング・PPR（Cache Components）に対応（出典: https://vercel.com/docs/frameworks/full-stack/nextjs 、2026-09-08 更新）。
- 追従の速さ: Next.js は Vercel が保守しているので、ほかの 3 つより遅れることはないと考えられる（公開と同時に使えるかを日付で確かめたわけではない）。

### 1.4 プレビュー・dev・カスタムドメイン・Cloudflare の DNS

- main 以外のブランチに push すると、プレビューデプロイが自動で作られる。ブランチごとの URL（常に最新）とコミットごとの URL がある（出典: https://vercel.com/docs/deployments/environments 、2026-09-17 更新）。
- **develop を dev にする方法**: 「Preview branch for staging」が **"All plans, including Hobby"**。ドメイン（例: `dev.sekirepo.com`）をプロジェクトに足し、**Preview** と **Git Branch = develop** を選ぶ。ブランチ専用の環境変数も設定できる。名前の付いた環境（Custom Environments）は Pro 以上（Pro は 1 プロジェクトに 1 つ）（出典: 同上）。
- Hobby のカスタムドメインは "a limit of 50 custom domains per project"。apex（`sekirepo.com`）は A レコード、サブドメインは "Each project has a unique CNAME record e.g. `d1d4fc829fe7bc7c.vercel-dns-017.com`"（出典: https://vercel.com/docs/domains/working-with-domains/add-a-domain 、2026-09-16 更新）。今の `www` の CNAME もこの形（`.scratch/backend-infra/issues/17-dns-and-certificates.md`）。
- **Cloudflare に DNS を置く場合**: Vercel は「DNS only」（Cloudflare のプロキシ＝オレンジの雲をオフ）を勧めている。"You can keep Cloudflare as your DNS provider without enabling its reverse proxy." 理由は、Vercel 自身が CDN とセキュリティ機能を持つこと、キャッシュが二重になること、"The Bot Protection managed ruleset does not work when a reverse proxy is placed in front of Vercel." など（出典: https://vercel.com/kb/guide/cloudflare-with-vercel ）。今の `dns/` の方針（`proxied = false`）と合っている。

### 1.5 Terraform

- `vercel/vercel` プロバイダー v5.24.1（2026-10-23 公開）。`vercel_project`・`vercel_project_domain`・`vercel_project_environment_variable` などがある（出典: https://registry.terraform.io/v1/providers/vercel/vercel ）。
- `vercel_project_domain` に `git_branch`（"Deployments from this git branch will be assigned the domain name."）があるので、`dev.sekirepo.com` → develop の割り当ても Terraform で書ける（出典: https://github.com/vercel/terraform-provider-vercel/blob/main/docs/resources/project_domain.md ）。
- DNS のレコードは今のとおり `infrastructure/dns/` の `cloudflare_dns_record` で作る。Vercel の API トークンという秘密が 1 つ増える。

### 1.6 運用の手間

- ビルドとデプロイ: GitHub に push すると Vercel がビルドして公開する（今の運用と同じ）。
- ログ: Runtime Logs（関数のログ）は **Hobby が "1 hour of logs"、Pro が "1 day of logs"**。外へ送る Drains は Pro だけ（出典: https://vercel.com/docs/plans/hobby の比較表）。
- 1 日のデプロイ数は Hobby が 100。

---

## 2. AWS Amplify Hosting

### 2.1 料金と無料枠

料金ページの表記（出典: https://aws.amazon.com/amplify/pricing/ ）:

| 項目 | 無料枠（Free Tier） | 料金 |
| --- | --- | --- |
| Build and deploy（Standard 8 GB・4 vCPU） | "No cost up to 1,000 build minutes per month" | "$0.01 per minute" |
| Data storage | "No cost up to 5 GB stored on CDN per month" | "$0.023 per GB per month (this charge recurs until the app is deleted)" |
| Data transfer out | "No cost up to 15 GB per month" | "$0.15 per GB served" |
| Request count (SSR) | "No cost up to 500,000 requests per month" | "$0.30 per 1 million requests" |
| Request duration (SSR) | "No cost up to 100 GB-hours per month" | "$0.20 per hour (GB-hour)" |

- 無料枠は "Free for 12 months." の表記。2025-07-15 以降の新規アカウントは "up to $200 in AWS Free Tier credits" の仕組みになる（出典: 同上）。
- **このアカウントの場合**: 2024-12 作成で 12 か月の無料枠は 2025-12 に終わっていて、新規向けのクレジットも対象外（`.scratch/seki-repo-replace/issues/01-aws-account-free-tier.md`）。**上の表の「無料枠」は使えず、最初から料金の列で課金される**。料金ページに Amplify の Always Free の記述は見当たらなかった。
- **超えたとき**: 従量課金なので、止まらずに課金が続く。上限で止める仕組みはページにない（予算アラートで気づくだけ）。
- **固定費**: なし（WAF を付けると "$15/month per Amplify app + WAF costs"）。
- 金額の目安（自分で計算した値。ページの数値ではない）: ビルドを月 100 分なら $1.00、転送 5 GB なら $0.75、SSR 10 万リクエストなら $0.03 程度。

### 2.2 商用利用の条件

- AWS の Service Terms の「38. AWS Amplify」は "You must have all necessary rights to use any domain name that you use in conjunction with AWS Amplify." の 1 文だけで、非商用の制限はない（出典: https://aws.amazon.com/service-terms/ 、2026-11-04 閲覧、ページ内を "non-commercial" で検索しても該当なし）。広告・アフィリエイトを載せても条件は変わらない。

### 2.3 Next.js の機能への対応と追従の速さ

公式ドキュメント（出典: https://docs.aws.amazon.com/amplify/latest/userguide/ssr-amplify-support.html ）:

- "You can deploy apps built with Next.js versions up through Next.js 15"。"Amplify Hosting compute fully manages server-side rendering (SSR) for apps built with Next.js versions 12 through 15."
- Supported: SSR、SSG、**ISR**、**Middleware**、Image optimization、App directory など。
- **Unsupported**:
  - "Edge API Routes (*Edge middleware is not supported*)"
  - "***On-Demand* Incremental Static Regeneration (ISR)**"
  - "Next.js streaming"
  - "Running middleware on static assets and optimized images"
  - "Executing code after a response with `unstable_after`"
- `next/og` について公式の記述は見つからなかった（**未確認**）。
- **追従の速さ**: 調査日の Next.js の最新は 16.4.5 だが、公式ドキュメントは 15 までのまま。Next.js の公式ドキュメントでも Amplify は「Other Platforms」（Adapter API を使っておらず、Next.js の検証を受けていない）に入っている（出典: https://nextjs.org/docs/app/getting-started/deploying ）。
- **このサービスへの影響**: 今の 15.2.1 なら動く範囲だが、(a) Next.js 16 へ上げる、(b) 投稿直後の反映にオンデマンド再検証を使う、のどちらも公式の対応外になる。

### 2.4 プレビュー・dev・カスタムドメイン・Cloudflare の DNS

- Amplify はブランチごとにデプロイを持つ（`aws_amplify_branch`）。カスタムドメインのサブドメインごとにブランチを割り当てられるので、`dev.sekirepo.com` → develop にできる（Terraform の `aws_amplify_domain_association` の `sub_domain { branch_name, prefix }`）（出典: https://github.com/hashicorp/terraform-provider-aws/blob/main/website/docs/r/amplify_domain_association.html.markdown ）。
- PR ごとのプレビュー（Web previews）もある。ただし "each PR counts toward the Amplify quota of 50 branches per app"。**公開リポジトリでは SSR（`WEB_COMPUTE`）のアプリにプレビューを付けられない**（"you can't enable web previews for these types of apps if their repository is public"）。PR ごとのサブドメインの自動作成は Route 53 のドメインだけ（出典: https://docs.aws.amazon.com/amplify/latest/userguide/pr-previews.html ）。
- **Cloudflare に DNS を置く場合**（出典: https://docs.aws.amazon.com/amplify/latest/userguide/to-add-a-custom-domain-managed-by-cloudflare.html ）:
  - ACM の検証用 CNAME と、`www` → `xxxx.cloudfront.net` の CNAME を作る。apex は Cloudflare の CNAME flattening（apex に CNAME を書くと自動で A レコードに変える機能）で済む。
  - "you must first add your records using Cloudflare's **DNS only** mode"。検証用の CNAME は常に DNS only（"If you proxy the certificate record, certificate renewal fails"）。
  - 証明書は Amplify が ACM で自動発行し、13 か月ごとに自動更新。

### 2.5 Terraform

- AWS プロバイダー（調査日の最新は v6.71.0、2026-10-28）に `aws_amplify_app`・`aws_amplify_branch`・`aws_amplify_domain_association`・`aws_amplify_webhook`・`aws_amplify_backend_environment` がある（出典: https://registry.terraform.io/v1/providers/hashicorp/aws ）。
- `aws_amplify_app` を GitHub のリポジトリ付きで作るときは GitHub の個人アクセストークン（`access_token`）が要る。"The token is not stored, so after applying this attribute can be removed and the setup token deleted."。SSR は `platform = "WEB_COMPUTE"`（出典: https://github.com/hashicorp/terraform-provider-aws/blob/main/website/docs/r/amplify_app.html.markdown ）。
- `aws_amplify_domain_association` は検証用のレコード（`certificate_verification_dns_record`）とサブドメインの CNAME（`sub_domain.dns_record`）を出力するので、それを `cloudflare_dns_record` に渡せる（出典: 同上）。今の「AWS と Cloudflare を 1 つのルートで書く」形（`cdn` モジュール）と同じ流れになる。

### 2.6 運用の手間

- ビルドとデプロイ: Git の push で Amplify がビルドして公開する。
- ログ: Next.js の SSR のログは自動で CloudWatch Logs に送られ、Amplify のコンソールの「Hosting compute logs」でも見られる。Amplify に IAM ロールを作らせればログの権限は付いている（出典: https://docs.aws.amazon.com/amplify/latest/userguide/ssr-CloudWatch-logs.html ）。ロググループの名前と保存期間の既定は**未確認**（ロググループの保持期間を Terraform で決めたい場合に関係する）。

---

## 3. OpenNext を AWS に自分で載せる（Lambda＋S3＋CloudFront を Terraform で作る）

### 3.1 OpenNext とは・保守状況

- OpenNext は "takes the Next.js build output and converts it into packages that can be deployed across a variety of environments"（Next.js のビルド結果を AWS Lambda などで動く形に変換する）オープンソースのアダプター（出典: https://github.com/opennextjs/opennextjs-aws ）。
- `@opennextjs/aws` の最新は v4.1.15（2026-11-03 21:01 UTC）。ライセンスは MIT、アーカイブされていない。2026-08〜11 に 15 回リリースしている（出典: https://github.com/opennextjs/opennextjs-aws/releases 、 https://registry.npmjs.org/@opennextjs/aws ）。
- **追従の速さ**: v4.1.15 の `peerDependencies` は `next: ">=15.5.29 <16 || >=16.4.5"`。Next.js 16.4.5（セキュリティ修正）の公開（18:38 UTC）から**約 2 時間半後**に、それに合わせた版が出ている（出典: 同上）。
- README の文言は "OpenNext aims to support all Next.js 15 features." のままだが、上の `peerDependencies` は 16 系も対象にしている。

### 3.2 料金と無料枠

自分で作るので「OpenNext の料金」はなく、使う AWS のサービスの料金になる。

| サービス | 使い道 | 無料枠・料金 | 出典 |
| --- | --- | --- | --- |
| CloudFront | 配信 | Always Free: "1 TB of data transfer out to the internet per month"、"10,000,000 HTTP or HTTPS Requests per month" | https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/ |
| Lambda | サーバー（SSR）・画像最適化・再検証の関数 | "The free tier includes one million requests and 400,000 GB-seconds per month."（このアカウントでも使える Always Free であることは既存の調査で確認済み: `docs/research/aws-architecture.md`） | https://aws.amazon.com/lambda/pricing/ |
| SQS（キュー） | 時間ベースの再検証の順番待ち（FIFO） | "All customers can make 1 million Amazon SQS requests for free each month." | https://aws.amazon.com/sqs/pricing/ |
| DynamoDB | オンデマンド再検証のタグの表 | 無料枠は "25 GB of data storage"。リクエストの無料枠はプロビジョンド（容量を先に決める方式）のもの | https://aws.amazon.com/dynamodb/pricing/on-demand/ |
| S3 | 静的ファイルと ISR のキャッシュ | このアカウントは無料枠なし。東京で Standard $0.025/GB 月、PUT など 1,000 件 $0.0047、GET など 1 万件 $0.0037 | https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/ap-northeast-1/index.json （`docs/research/image-pipeline.md` で取得した値） |

- **固定費**: なし。小さいアクセスなら、ほぼ S3 の数セントだけになる見込み（自分の見積もりで、実測ではない）。
- **超えたとき**: 従量課金で止まらない。CloudFront を定額制 Free プランに入れれば超過料金はなくなるが、Free プランは 1 アカウント 3 つまでで、prod の `api` と `img` がすでに使う予定（`docs/research/aws-architecture.md`、`.scratch/backend-infra/issues/16-terraform-layout.md`）。`www` を入れると 3 つ目になる。
- Lambda@Edge（CloudFront の場所で動く Lambda）を使う構成にすると、"$0.60 per million requests" で無料枠の記述はない（出典: https://aws.amazon.com/lambda/pricing/ ）。ミドルウェアを通常の Lambda の中で動かす既定の構成なら不要。

### 3.3 商用利用の条件

- AWS の各サービスの条件に、非商用の制限は見当たらない（2.2 と同じ）。OpenNext は MIT ライセンスで商用利用もできる。

### 3.4 Next.js の機能への対応

- README の機能一覧: App & Pages Router、SSG、SSR、**ISR**、**Middleware**、Server actions、Image optimization、"Running at edge" など（出典: https://github.com/opennextjs/opennextjs-aws ）。公式ドキュメントでは "Composable Caching (`'use cache'`)"・"Support for after" も挙がっている（出典: https://opennext.js.org/aws ）。
- オンデマンド再検証: 公式のアーキテクチャの説明に、タグを入れる表（revalidation table）を作る仕組み（Tag Provider）がある（出典: https://opennext.js.org/aws/inner_workings/architecture ）。
- `next/og`: 公式リポジトリの e2e テスト（`packages/tests-e2e/tests/appRouter/og.test.ts`）に、`opengraph-image` と API ルートでの OG 画像の生成のテストがある（出典: https://github.com/opennextjs/opennextjs-aws/blob/main/packages/tests-e2e/tests/appRouter/og.test.ts ）。
- 必要な AWS の部品（公式のアーキテクチャ）: 静的ファイルの置き場（S3）、ISR のキャッシュの置き場（"These files should not be publicly accessible"）、サーバーの Lambda、画像最適化の Lambda（sharp・arm64）、再検証の Lambda（"polls the queue ... and sends a HEAD request"）、FIFO のキュー、タグの表、任意で warmer（コールドスタート＝初回の起動の遅さを減らすために定期的に起こす）の Lambda（出典: https://opennext.js.org/aws/inner_workings/architecture ）。

### 3.5 プレビュー・dev・カスタムドメイン・Cloudflare の DNS

- ブランチごとのプレビューの仕組みはない。dev は `environments/dev/` に同じ構成をもう 1 つ作り、develop のビルドをそこへ載せる形になる（自分の判断）。
- カスタムドメインは、今の `cdn` モジュールと同じ流れ（ACM（us-east-1）→ Cloudflare に検証用 CNAME → CloudFront → Cloudflare に CNAME）で作れる。

### 3.6 Terraform

- 公式は "The easiest way to deploy OpenNext to AWS is with SST." と SST（OpenNext のチームが保守するデプロイの道具。中身は Pulumi）を勧めている。Terraform は "community-contributed" として 2 つのモジュールが載っていて、"Many of these are no longer maintained, so newer versions of OpenNext may not be supported." と注記がある（出典: https://opennext.js.org/aws/get_started ）。
  - `RJPearson94/terraform-aws-open-next`: 最新 v3.7.1（2026-07-12）。README は "Open Next v1 (legacy module - this is deprecated), v2 and v3" に対応と書いている。今の OpenNext は v4 なので、**v4 で使えるかは未確認**（出典: https://github.com/RJPearson94/terraform-aws-open-next ）。
  - `nhs-england-tools/terraform-aws-opennext`: 最新 v1.0.7（2026-10-08）。対応する OpenNext の版は README に書かれていない（**未確認**）（出典: https://github.com/nhs-england-tools/terraform-aws-opennext ）。
- 自分で書く場合、S3・CloudFront（ビヘイビアが複数）・Lambda 3〜4 つ・SQS・DynamoDB・IAM と、ビルド結果（`.open-next/` の中身）を S3 と Lambda に載せる手順を、4 つの中で最も多く自分で書くことになる。OpenNext の版を上げたときに出力の形が変わると、Terraform 側も直す必要がある。

### 3.7 運用の手間

- ビルドとデプロイ: `npx @opennextjs/aws@latest build` → 静的ファイルを S3 に同期 → Lambda のコードを更新 → CloudFront のキャッシュを消す、を CI に書く（ドキュメントの手順をもとにした自分の整理）。
- ログ: Lambda のログは CloudWatch Logs に出る（API の Lambda と同じ扱いで、保持期間を Terraform で決められる）。

---

## 4. Cloudflare Workers（OpenNext の Cloudflare 版）

### 4.1 料金と無料枠

Workers の料金（出典: https://developers.cloudflare.com/workers/platform/pricing/ ）:

| 項目 | Free | Paid（Standard） |
| --- | --- | --- |
| リクエスト | "100,000 per day" | "10 million included per month / +$0.30 per additional million" |
| CPU 時間 | "10 milliseconds of CPU time per invocation" | "30 million CPU milliseconds included per month / +$0.02 per additional million CPU milliseconds"（1 回の上限は 5 分、既定 30 秒） |
| 最低料金 | なし | "a minimum charge of $5 USD per month for an account" |
| 静的ファイル | "Requests to static assets are free and unlimited." | 同じ |

OpenNext の ISR に使う部品の Free の枠（出典: 同上）:

- R2（ファイルの置き場。S3 に近い）: 月 10 GB-month の保存、Class A 100 万回、Class B 1,000 万回。転送料は無料。
- Durable Objects（状態を持てる小さなサーバー。再検証のキューに使う）: 1 日 10 万リクエスト、1 日 13,000 GB-s。
- D1（SQLite のデータベース。オンデマンド再検証のタグに使う）: 1 日 500 万行の読み取り、1 日 10 万行の書き込み、5 GB。

その他:

- Workers Logs: Free は "200,000 per day"・保存 "3 Days"、Paid は月 2,000 万件・保存 7 日（出典: https://developers.cloudflare.com/workers/observability/logs/workers-logs/ ）。
- Workers Builds（Cloudflare の CI）: Free は "3,000 per month" のビルド時間、同時 1 本、1 回 20 分まで（出典: https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/ 、2026-10-28 更新）。
- **超えたとき（Free）**: "Accounts on the Workers Free plan have a daily request limit of 100,000 requests, resetting at midnight UTC. When a Worker exceeds this limit, Cloudflare returns **Error 1027**."。**課金されず止まる**（日本時間の 9 時に戻る）。ルートの設定で「fail open（Worker を通さない）」か「fail closed（エラーページ）」を選ぶ（出典: https://developers.cloudflare.com/workers/platform/limits/ ）。Next.js のサイトは Worker が全部を返すので、fail open にしても代わりに返すものはないと考えられる（**未確認**）。
- **CPU 時間の注意**: Free は 1 リクエスト 10 ms。同じページに "The average Worker uses approximately 2.2 ms per request. Heavier workloads that handle authentication, server-side rendering, or parse large payloads typically use 10-20 ms." とあり、超えると Error 1102（出典: 同上）。ISR でキャッシュから返すときは軽いが、作り直すときや `next/og` で画像を作るときに 10 ms に収まるかは**未確認**（実際に測る必要がある）。
- **固定費**: Free はなし。Paid は月 $5。

### 4.2 商用利用の条件

- Cloudflare の Self-Serve Subscription Agreement（出典: https://www.cloudflare.com/terms/ 、2026-11-04 閲覧）に、無料プランを非商用に限る文言はない。2.6 節「Free & Trial Services」は、無料のサービスをいつまで無料で出すか（Cloudflare の判断で終えられる）を定めている。
- 無料のサービスに関わる制限は 2.2.1 節 (h) の "process or collect personal or business credit card information on any web property that is receiving Free Services" だけ（無料のサービスを受けるサイトでクレジットカード情報を扱ってはいけない）。広告・アフィリエイトのリンクはこれに当たらない。

### 4.3 Next.js の機能への対応と追従の速さ

- `@opennextjs/cloudflare` の最新は 1.20.16（2026-11-03 21:52 UTC）。`peerDependencies` は `next: ">=15.5.29 <16 || >=16.4.5"` で、**Next.js 16.4.5 の約 3 時間後**に追従した。2026-08〜11 に 15 回リリースしている（出典: https://github.com/opennextjs/opennextjs-cloudflare/releases 、 https://registry.npmjs.org/@opennextjs/cloudflare ）。
- 公式ドキュメント: "All minor and patch versions of Next.js 16 and the latest minors of Next.js 14 and 15 are supported."（出典: https://opennext.js.org/cloudflare 、ソース https://github.com/opennextjs/docs/blob/main/pages/cloudflare/index.mdx ）
- 対応している機能（同上）: App Router、Route Handlers、SSG、SSR、**Middleware**、Image optimization（Cloudflare Images を使う設定）、PPR、**ISR**、`after`、`'use cache'`、Turbopack。
- 対応していない機能（同上）: "Node Middleware introduced in 15.2 are not yet supported"（Node.js のランタイムで動くミドルウェア）。
- オンデマンド再検証: `revalidateTag` / `revalidatePath` に対応。小さいサイト向けの推奨は「ISR のキャッシュ = R2、キュー = Durable Objects、タグ = D1（`D1NextModeTagCache`）」（出典: https://github.com/opennextjs/docs/blob/main/pages/cloudflare/caching.mdx ）。
- `next/og`: 公式リポジトリの e2e テストに `opengraph-image` と、"next/og (vercel/og) to work in API route" のテストがある（出典: https://github.com/opennextjs/opennextjs-cloudflare/blob/main/examples/e2e/app-router/e2e/og.test.ts ）。
- Next.js の公式ドキュメントでは、Cloudflare は「Other Platforms」で、"Cloudflare and Netlify are working on verified adapters built on the Adapter API." と書かれている（出典: https://nextjs.org/docs/app/getting-started/deploying ）。
- **Worker のサイズの上限の食い違い**: Cloudflare 公式の上限のページは Free・Paid とも "64 MiB"（圧縮前）で "There is no compressed size limit." と書いている（出典: https://developers.cloudflare.com/workers/platform/limits/ ）。OpenNext のドキュメントには「Free 3 MiB・Paid 10 MiB（圧縮後）」のままの記述が残っている（出典: https://github.com/opennextjs/docs/blob/main/pages/cloudflare/index.mdx ）。Cloudflare 公式のほうが新しい情報と考えられるが、実際にデプロイして確かめるのが確実（**未確認**）。

### 4.4 プレビュー・dev・カスタムドメイン・Cloudflare の DNS

- **カスタムドメイン**: DNS がもう Cloudflare にあるので、Worker に Custom Domain を足すと "Cloudflare will create DNS records and issue necessary certificates on your behalf."。ただし "You cannot create a Custom Domain on a hostname with an existing CNAME DNS record"。つまり今の `www` の Vercel 向け CNAME は、切り替えのときに消す必要がある（出典: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/ 、2026-09-29 更新）。
- **ブランチごとのプレビュー（Worker Previews）**: "Previews give each branch an isolated, production-like environment under the same Worker."。`npx wrangler preview` でブランチごとのプレビューを作る。Previews は本番の設定を引き継がず、変数・秘密・バインディング（R2 などとのつなぎ）を別に設定する。URL は `workers.dev` か、カスタムドメインの `<preview-name>.app.example.com` の形。"Preview URLs are public by default."。Free は "Previews per Worker: 100"（出典: https://developers.cloudflare.com/workers/previews/ 、 https://developers.cloudflare.com/workers/previews/custom-domains/ 、2026-09-24 更新）。
- Workers Builds（Cloudflare の CI）は、本番のブランチへの push で本番を、ほかのブランチへの push でプレビューを作る（出典: https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/ 、2026-10-01 更新）。
- **develop を `dev.sekirepo.com` にする方法**: (a) Preview の名前を develop にしてカスタムドメインのプレビューを使う（URL が `develop.<ドメイン>` の形になる）、(b) dev 用に別の Worker を作り、`dev.sekirepo.com` を Custom Domain にする、の 2 通りが考えられる。どちらが Workers Builds と組み合わせやすいかは**未確認**。

### 4.5 Terraform

- `cloudflare` プロバイダー v5.28.1（2026-10-20 公開）に `cloudflare_worker`・`cloudflare_worker_version`・`cloudflare_workers_deployment`・`cloudflare_workers_custom_domain`・`cloudflare_workers_route`・`cloudflare_r2_bucket`・`cloudflare_d1_database` がある（出典: https://registry.terraform.io/v1/providers/cloudflare/cloudflare ）。
- OpenNext の公式の手順は、ビルドとデプロイを `@opennextjs/cloudflare` のコマンド（中で Wrangler を呼ぶ）で行う（出典: https://github.com/opennextjs/docs/blob/main/pages/cloudflare/get-started.mdx ）。Terraform は入れ物（R2・D1・ドメイン）だけにして、コードは Wrangler で流す分け方になると考えられる。Terraform と Wrangler で同じ Worker を管理したときに差分が出ないかは**未確認**。
- 今の Cloudflare の API トークンは「DNS の編集だけ」なので、Workers・R2・D1 の権限を足した別のトークンが必要になる。

### 4.6 運用の手間

- ビルドとデプロイ: Workers Builds（Git の push で動く）か、GitHub Actions から `opennextjs-cloudflare deploy`。
- ログ: Workers Logs（Free は 3 日保存）。`wrangler tail` で流れているログも見られる。
- Next.js のアプリは Node.js のランタイム前提（`export const runtime = "edge"` は消す）（出典: https://github.com/opennextjs/docs/blob/main/pages/cloudflare/get-started.mdx ）。

---

## 5. 比較表

| 比べる点 | Vercel Hobby | Vercel Pro | Amplify Hosting | OpenNext on AWS（自前） | Cloudflare Workers Free（OpenNext） |
| --- | --- | --- | --- | --- | --- |
| 固定費 | なし | **月 $20** | なし | なし | なし（Paid は月 $5） |
| 無料枠 | 転送 100 GB・関数 100 万回・ISR 読み 100 万 / 書き 20 万（月） | $20 のクレジット＋定額 CDN（100 万リクエスト・1 TB） | **このアカウントは無料枠なし** | Lambda・CloudFront・SQS の Always Free。S3 は少額 | 1 日 10 万リクエスト、静的ファイルは無料・無制限 |
| 超えたとき | **止まる**（30 日待つ） | 課金（既定で $200 で通知、止める設定も可） | 課金 | 課金 | **止まる**（Error 1027、UTC 0 時に戻る） |
| 広告・アフィリエイト | **広告は不可**（商用）。アフィリエイトは「主な目的」なら不可、少量は未確認 | 可 | 可 | 可 | 可（無料のサイトでカード情報を扱うのは不可） |
| ISR（時間ベース） | ○ | ○ | ○ | ○ | ○（R2 など） |
| オンデマンド再検証 | ○ | ○ | **×（Unsupported）** | ○（DynamoDB のタグ） | ○（D1 のタグ） |
| `next/og` | ○ | ○ | 未確認 | ○（e2e テストあり） | ○（e2e テストあり。Free の 10 ms に収まるかは未確認） |
| ミドルウェア | ○ | ○ | ○（Edge は ×） | ○ | ○（Node のミドルウェアは ×） |
| Next.js 16 | ○ | ○ | **公式は 15 まで** | ○ | ○ |
| 最新版への追従 | 最速（Verified Adapter） | 同左 | 遅い（16 が未対応） | 16.4.5 の約 2.5 時間後 | 16.4.5 の約 3 時間後 |
| develop → dev | ○（Preview のブランチにドメインを割り当て。Hobby 可） | ○（Custom Environment も可） | ○（サブドメインにブランチを割り当て） | 自分で dev の構成を作る | ○（Previews か dev 用の Worker） |
| PR ごとのプレビュー | ○ | ○ | 公開リポジトリの SSR は不可 | なし | ○（既定で公開） |
| Cloudflare の DNS | DNS only の CNAME（今と同じ） | 同左 | DNS only の CNAME（検証用は常に DNS only） | 今の `cdn` モジュールと同じ | Worker に足すだけで自動 |
| Terraform | `vercel/vercel` 5.24.1 | 同左 | `aws_amplify_*`（GitHub のトークンが要る） | 全部自分で書く（モジュールは古い） | `cloudflare_worker*`。コードは Wrangler |
| ログ | 1 時間 | 1 日・Drains 可 | CloudWatch Logs | CloudWatch Logs | Workers Logs 3 日 |
| 手間（相対） | 最小 | 最小 | 小 | **大** | 中（キャッシュの設定・CPU の確認） |

## 6. 判断材料

- **固定費なしで、広告の選択肢も残す**という条件を両方満たすのは、Amplify・OpenNext on AWS・Cloudflare Workers Free の 3 つ。Vercel Hobby は広告を載せた時点で Pro（月 $20）に上げることになる。
- 3 つのうち、**オンデマンド再検証と Next.js 16 に対応している**のは OpenNext on AWS と Cloudflare Workers。Amplify はどちらも公式の対応外。
- OpenNext on AWS と Cloudflare Workers の差は、主に「手間」と「Free の CPU 10 ms」。Cloudflare は DNS がすでにあるのでドメインまわりが最も簡単だが、SSR と OG 画像が 10 ms に収まらなければ月 $5 になる。OpenNext on AWS は Terraform で書く量が最も多いが、今の AWS の構成（`cdn` モジュール、CloudWatch Logs）に乗せられる。
- 「まず Vercel Hobby で始めて、広告を入れるときに移す」こともできる。その場合、移す先で Next.js の機能（特にオンデマンド再検証）が同じように動くかを、移す前に確かめる必要がある。

## 7. 未確認の点（試して確かめるもの）

> 2026-11-09 追記：Cloudflare Workers Free の CPU 時間と Worker のサイズは実測した（`.scratch/frontend/issues/10-workers-cpu-prototype.md`）。CPU 時間は収まらず（キャッシュから返すだけで中央値 42 ms、`next/og` は 170 ms 前後）、サイズは gzip 後 1.8 MiB でデプロイできた。

- Vercel Hobby で、座席レポのサイトにアフィリエイトのリンクを少し混ぜる程度が「商用」に当たるか（Vercel のサポートに聞く）
- Amplify Hosting で `next/og` が動くか、SSR のロググループの名前と保持期間の既定
- Amplify Hosting で Next.js 16 を動かせるか（公式は 15 まで）
- OpenNext v4 の出力を、コミュニティの Terraform モジュール（RJPearson94 v3.7.1、nhs-england-tools v1.0.7）で扱えるか
- Cloudflare Workers Free で、ISR の作り直しと `next/og` の画像の生成が 1 リクエスト 10 ms の CPU 時間に収まるか
- Cloudflare の Worker のサイズの上限（Cloudflare 公式は 64 MiB・圧縮の上限なし、OpenNext のドキュメントは Free 3 MiB）のどちらが今の実際の値か
- Cloudflare Workers で develop を `dev.sekirepo.com` にするのに、Previews と dev 用の別 Worker のどちらが Workers Builds と組み合わせやすいか
- Cloudflare の Worker を Terraform と Wrangler の両方で触ったときに差分が出ないか
- Free の上限を超えて Error 1027 になったとき、fail open の設定でサイトがどう見えるか

# ホスティングの調査

Type: research
Status: resolved（2026-11-04）
Blocked by:

## Question

Next.js のフロント（`www.sekirepo.com`、dev は develop ブランチ）を載せる先の候補を、一次情報で比べる。候補は次の 4 つ。

- Vercel（Hobby / Pro）
- AWS Amplify Hosting
- OpenNext を AWS に自分で載せる（Lambda＋S3＋CloudFront を Terraform で作る）
- Cloudflare Workers（OpenNext の Cloudflare 版）

比べる点：

- 料金と無料枠、固定費の有無。無料枠を超えたときに課金されるのか止まるのか
- **商用利用の条件**（Vercel Hobby は非商用に限られる。広告・アフィリエイトを将来載せるとどうなるか）
- ISR・オンデマンド再検証・`next/og`・ミドルウェアへの対応と、最新の Next.js への追従の速さ
- ブランチごとのプレビュー（develop を dev として使えるか）、カスタムドメイン、DNS を Cloudflare に置いたときの設定
- Terraform で管理できるか（[Terraform の構成](../../backend-infra/issues/16-terraform-layout.md) との相性）
- 運用の手間（ビルドとデプロイの流れ、ログ）

前提：DNS は Cloudflare（[DNS の移行と証明書の計画](../../backend-infra/issues/17-dns-and-certificates.md)）、API は `api.sekirepo.com`（API Gateway＋CloudFront）、画像は `img.sekirepo.com`（CloudFront）。月の想定アクセスは小さい（個人のサービス）。

## Answer

調査：[docs/research/frontend-hosting.md](../../../docs/research/frontend-hosting.md)

- **Vercel Hobby**：$0 で、超えると課金ではなく止まる（30 日待つ）。規約で非商用に限られ、商用の例に「Google AdSense などの広告を載せること」がある。広告を載せたら Pro（月 $20 の固定費）が要る。アフィリエイトは「サイトの主な目的」のときだけ例に挙がり、少し混ぜる程度の扱いは未確認。寄付は商用に当たらない。Next.js への対応は最も早く完全。
- **Amplify Hosting**：固定費なしの従量課金だが、このアカウントは無料枠が終わっているので最初から課金される。Next.js は公式に 15 まで、オンデマンド ISR は Unsupported で、Next.js 16 とオンデマンド再検証の方針とぶつかる。
- **OpenNext を AWS に自分で載せる**：Lambda・CloudFront・SQS の Always Free に収まりほぼ $0。Next.js 16.4.5 には約 2 時間で追従した。ただし S3・CloudFront・Lambda 3 つ・SQS・DynamoDB・IAM を Terraform で全部自分で書く。公式は SST を勧め、Terraform のモジュールはコミュニティ製で今の版で使えるかは未確認。ブランチごとのプレビューも自分で作る。
- **Cloudflare Workers（OpenNext）**：Free は $0 で商用可、超えると止まる（1 日 10 万リクエストで Error 1027）。ISR とオンデマンド再検証は R2・Durable Objects・D1 で動く。DNS がすでに Cloudflare なので、カスタムドメインは Worker に足すだけ。弱点は Free の CPU 時間が 1 リクエスト 10 ms で、足りなければ Paid（月 $5 の固定費）。
- **4 条件**（固定費なし・広告の選択肢を残す・オンデマンド再検証・Next.js 16）をすべて満たすのは、OpenNext on AWS と Cloudflare Workers の 2 つ。差は、手間（AWS）か、10 ms に収まるか（Cloudflare）。
- 注意点：
  - Worker のサイズの上限は、Cloudflare 公式（64 MiB）と OpenNext のドキュメント（Free 3 MiB）で食い違っている（未確認）。
  - Cloudflare や Vercel を Terraform で扱うなら、今の DNS 編集だけのトークンとは別の権限が要る。Workers の Custom Domain は、CNAME がすでにある名前には作れない。そのため、切り替えのときは今の `www` の CNAME を先に消す。
  - CloudFront の定額制 Free プランは 1 アカウント 3 つまでで、`www` に使うと prod の `api`・`img` と合わせて 3 つ目になる。

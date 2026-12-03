# フロントは Cloudflare Workers の Free プランに OpenNext で載せる

> **取り消し（2026-11-09）**：実測で、Free の CPU 時間（1 リクエスト 10 ms）に収まらなかった。ISR のページをキャッシュから返すだけで中央値 42 ms、`next/og` は 170 ms 前後で、一部のリクエストは打ち切られて 503 になった（`.scratch/frontend/issues/10-workers-cpu-prototype.md`）。載せ先は決め直し、Netlify Free にした（[ADR 0011](0011-frontend-on-netlify-free.md)）。また、本文の「DNS もすでに Cloudflare にある」は誤りで、正しくは「DNS は Cloudflare に移すと決めてある」。

Next.js のフロント（`www.sekirepo.com`）は、Vercel ではなく Cloudflare Workers の Free プランに、OpenNext の Cloudflare 版（`@opennextjs/cloudflare`）で載せる。固定費なし・広告を載せる余地・オンデマンド再検証・Next.js 16 の 4 つを、最も少ない手間で満たすため。Free は上限を超えても課金されずに止まり、DNS もすでに Cloudflare にある。ISR のキャッシュは R2、作り直しの順番待ちは Durable Objects に置く。

## Considered Options

- **Vercel Hobby**：手間は最小で、Next.js への対応も最も早い。ただし規約で非商用に限られ、広告を載せると Pro（月 $20 の固定費）が要る。「今は Hobby、広告を入れるときに移す」案は、移すときにキャッシュの置き場やデプロイの仕組みを作り直すことになるので取らなかった。
- **AWS Amplify Hosting**：Next.js は 15 までの対応で、オンデマンド ISR は対応外。
- **OpenNext on AWS（Lambda＋S3＋CloudFront を Terraform で作る）**：ほぼ $0 で、バックエンドと同じ AWS にまとまる。ただし部品が最も多く、Terraform のモジュールは古く、上限を超えると課金される。Cloudflare の Free の CPU 時間が足りないときの切り替え先にする。
- **Cloudflare Workers Paid**：月 $5 の固定費。

## Consequences

- Free は CPU 時間が 1 リクエスト 10 ms まで。収まるかを実測するまで、この決定は条件付き。ページの作り直しが収まらなければ OpenNext on AWS に切り替える（同じ OpenNext なので、アプリのコードはほぼそのまま移せる）。
- Free は 1 日 10 万リクエストまで（静的ファイルは数えない）。超えると日本時間 9 時までエラーになる。`<Link>` のプリフェッチはリクエスト数を増やす。
- Worker 本体・カスタムドメイン・Durable Objects は Wrangler（`frontend/wrangler.jsonc`）が持ち、R2（とオンデマンド再検証を使うなら D1）は Terraform が作る。Terraform は Worker に触らない。
- バックエンドは AWS、フロントは Cloudflare と、2 つのクラウドにまたがる。ログもそれぞれ（CloudWatch Logs と Workers Logs）に分かれる。
- Next.js のコードは Node.js のランタイム前提で書く（`runtime = "edge"` は使わない）。

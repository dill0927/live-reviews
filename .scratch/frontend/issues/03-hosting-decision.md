# ホスティングの決定

Type: grilling
Status: resolved
Blocked by: 01, 02

## Question

「ホスティングの調査」の 4 候補から、フロントを載せる先を決める。

- 費用・商用利用の条件（収益化は今は予定なし、将来の可能性は残したい）・ISR への対応・手間・ポートフォリオとしての強さのどれを重く見るか
- dev（develop ブランチ）と prod の分け方
- 今の Vercel のプロジェクトと DNS のレコード（`sekirepo.com` の A、`www` の CNAME）をどうするか。変えるなら [DNS の移行と証明書の計画](../../backend-infra/issues/17-dns-and-certificates.md) と [Terraform の構成](../../backend-infra/issues/16-terraform-layout.md) に追記する
- ADR の 3 条件を満たすなら ADR に残す

## Resolution（2026-11-06）

> **取り消し（2026-11-09）**：「[Cloudflare Workers Free の CPU 時間の実測](10-workers-cpu-prototype.md)」で、キャッシュから返すだけでも CPU 時間が 10 ms を超えた（中央値 42 ms）。載せ先は「[ホスティングの決め直し](11-hosting-redecision.md)」で決め直す。また、下の「DNS がすでに Cloudflare にある」は誤りで、正しくは「Cloudflare に移すと決めてある」（移行は縦切り 1 の最初）。

### 決めたこと

- **フロントは Cloudflare Workers の Free プランに、OpenNext の Cloudflare 版（`@opennextjs/cloudflare`）で載せる**。[ADR 0010](../../../docs/adr/0010-frontend-on-cloudflare-workers.md)。
  - 理由：固定費なし・広告の余地・オンデマンド再検証・Next.js 16 の 4 つを、最も少ない手間で満たす。上限を超えても課金されずに止まる。DNS がすでに Cloudflare にある。
  - Amplify は Next.js 16 とオンデマンド再検証に対応していないので外した。Vercel Pro（月 $20）と Workers Paid（月 $5）は固定費なので外した。
  - 「今は Vercel Hobby、広告を入れるときに移す」案も検討した。今の手間は最小だが、広告を入れるときにキャッシュの置き場やデプロイの仕組みを作り直し、オンデマンド再検証などを確かめ直すことになる。その作業を今の 1 回で済ませるため、取らなかった。
  - **条件付き**：Free の CPU 時間（1 リクエスト 10 ms）に収まるかを「[Cloudflare Workers Free の CPU 時間の実測](10-workers-cpu-prototype.md)」で確かめる。ページの作り直しが収まらなければ、OpenNext on AWS に切り替える（同じ OpenNext なので、アプリのコードはほぼそのまま移せる）。`next/og` だけが超える場合は、OG 画像の作り方で対処する。
- **1 日 10 万リクエストの上限**：静的ファイルは数えず、画像は `img`（CloudFront）から返すので、数えるのはページと RSC のリクエストだけ。個人のサービスなら届きにくいと判断した。ただし `<Link>` のプリフェッチは画面に見えているリンクの数だけリクエストになるので、使い方は「[ディレクトリ構成と API クライアント](08-layout-and-api-client.md)」で気にかける。届いた場合、課金はされず、日本時間 9 時までエラーになる。
- **dev と prod**：Worker を環境ごとに分ける。`sekirepo-prod-web`（`www.sekirepo.com`）と `sekirepo-dev-web`（`www-dev.sekirepo.com`、develop ブランチ）。Previews は使わない（R2 などとのつなぎや環境変数を別に設定し直す必要があり、別の Worker のほうが dev と prod が混ざらない）。
- **PR ごとのプレビュー**：今は使わない。URL が既定で公開になるうえ、URL が増えるたびに `api-dev` の CORS と Supabase のリダイレクト先に許可を足すことになるため。必要になったら足す。
- **Terraform と Wrangler の分担**：
  - Wrangler（`frontend/wrangler.jsonc`）が持つもの：Worker 本体、カスタムドメイン（`custom_domain: true`）、Durable Objects（作り直しの順番待ち）、R2 などとのつなぎ。Terraform は Worker に触らない（同じ Worker を両方から触ったときの差分を避ける）。
  - Terraform（`environments/dev`・`prod` のルートに直接書く）が持つもの：ISR のキャッシュを置く R2 のバケット（`sekirepo-<env>-web-cache`）。D1（オンデマンド再検証のタグの記録）は、「[投稿直後の一覧への反映](06-post-and-revalidation.md)」でオンデマンド再検証を使うと決まったときに足す。
  - Terraform 用の Cloudflare のトークンに R2 の編集権限を足す（D1 を使うなら D1 も）。手元の Wrangler は `wrangler login`。
  - デプロイを誰が行うか（Workers Builds か GitHub Actions か）は CI/CD のマップへ回す。
- **R2・D1・Durable Objects の役目**（OpenNext の用語）：R2 は incremental cache（ISR で作った HTML と RSC のデータ、`use cache` の結果）。D1 は tag cache（タグを最後に再検証した時刻）。Durable Objects は queue（同じページの作り直しが同時に何本も走らないようにする）。Worker はリクエストごとに起動して消え、自分では何も覚えておけないため、これらが要る。
- **今の Vercel と DNS**：新しいフロントに切り替える日までは Vercel をそのまま動かす。切り替えの日に、`dns/` から `www` の CNAME とルートの A を消す。`www` は Worker のカスタムドメインにする。ルートの `sekirepo.com` は、プロキシをオンにしたダミーの A（`192.0.2.1`）を置き、Cloudflare の Redirect Rule で `https://www.sekirepo.com/...` に 301 で転送する（Worker を通さないので、リクエスト数に数えない）。Vercel のプロジェクトは、切り替えて数日問題がなければ消す。

### 書いたもの

- このチケット
- [ADR 0010](../../../docs/adr/0010-frontend-on-cloudflare-workers.md)
- 新しいチケット「[Cloudflare Workers Free の CPU 時間の実測](10-workers-cpu-prototype.md)」

### 申し送り

- [投稿直後の一覧への反映](06-post-and-revalidation.md)へ：オンデマンド再検証を使うなら、タグの記録に D1 を足す（Terraform と、Cloudflare のトークンの権限）。
- バックエンド＋インフラの「[DNS の移行と証明書の計画](../../backend-infra/issues/17-dns-and-certificates.md)」と「[Terraform の構成](../../backend-infra/issues/16-terraform-layout.md)」へ：上の DNS と Terraform の分担を補足として追記した。
- CI/CD のマップへ：フロントのデプロイ（Workers Builds か GitHub Actions の `opennextjs-cloudflare deploy` か）。CI 用の Cloudflare のトークンに Workers の権限が要る。

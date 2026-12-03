# フロントは Netlify の Free プランに載せる

Next.js のフロント（`www.sekirepo.com`）は Netlify の Free プランに載せる。「広告を入れても固定費なし」「使った分だけの請求は受け入れる」「手間は少なく」の物差しをすべて満たす唯一の候補だったため。Free は月 300 クレジットを使い切ると課金されずに止まり、Free でも商用（広告）を禁じていない。

前回の [ADR 0010](0010-frontend-on-cloudflare-workers.md)（Cloudflare Workers Free）は公式の記述だけで決め、実測で覆った。今回はデプロイして確かめてから書いた（`.scratch/frontend/issues/12-netlify-prototype.md`）。Next.js 16 の Cache Components・オンデマンド再検証（`revalidateTag(tag, { expire: 0 })`）・`next/og` は、どれも Free で動いた。

DNS は Cloudflare のままにする。Netlify はフロントだけを持ち、DNS は持たない。DNS を載せ先から切り離しておけば、載せ先を替えるときは行き先を書き換えるだけで済むため。

## Considered Options

- **Vercel Hobby**：広告を入れると Pro（月 $20 の固定費）が要る。
- **Cloudflare Workers Paid**：月 $5 の固定費。使いすぎを止める上限もない。Cache Components は OpenNext の Cloudflare 版で壊れた。
- **OpenNext on AWS（Terraform）**：ほぼ $0 で、東京に置ける。ただし OpenNext v4 に対応した Terraform のモジュールがなく、書く量と保守の負担が最も大きい。Netlify に止められたときや、ISR が動かなくなったときの切り替え先にする。
- **OpenNext on AWS（SST）**：書く量は減るが、SST の更新が 2026-07 以降ほぼ止まっている。
- **Cloud Run**：止まるたびに ISR のキャッシュが消える。

## Consequences

- prod は `main` の本番のデプロイ、dev は `develop` のブランチデプロイ。ブランチデプロイはクレジットを使わないが、本番のデプロイは CLI からでも 1 回 15 クレジットかかる（月 20 回で枠を使い切る）。
- dev の URL は `develop--<サイト名>.netlify.app`。DNS が Cloudflare にあると、ブランチデプロイに `www-dev.sekirepo.com` のような好きな名前を付けられないため。dev は `sekirepo.com` と Cookie を共有できない。
- `www` の CNAME は、Cloudflare のプロキシをオフにする（Netlify の推奨。オンだと証明書を出せず、デプロイが反映されないことがある）。
- 関数は米国（オハイオ）で動き、Free では変えられない。日本からはシンガポールの Edge につながる。Edge に当たれば 0.1 秒以内だが、アクセスが少ないうちは外れが多く、そのときは 0.3〜2 秒かかる。
- 新しいアカウントでは、すべてのデプロイに「チームのメンバーだけ見られる」保護が既定で付くので、本番のサイトでは外す。
- クレジットを使い切ると、アカウントの全サイトが月末まで止まる。Free のサイトは予告なしに止められうる（契約書 5.1）。

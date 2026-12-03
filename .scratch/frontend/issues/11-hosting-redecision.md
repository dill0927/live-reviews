# ホスティングの決め直し

Type: grilling
Status: resolved
Blocked by: 10

## Question

「[Cloudflare Workers Free の CPU 時間の実測](10-workers-cpu-prototype.md)」で、Free の CPU 時間（1 リクエスト 10 ms）に収まらないと分かった（キャッシュから返すだけで中央値 42 ms、OG 画像は 170 ms 前後）。「[ホスティングの決定](03-hosting-decision.md)」を取り消し、フロントの載せ先を決め直す。

- 候補：OpenNext on AWS（あらかじめ決めていた切り替え先。Terraform で書く量が最も多い）、Cloudflare Workers Paid（月 $5 の固定費）、Vercel Hobby（広告を載せるときに移す）など。「固定費のかかる構成は使わない」という方針をこのまま保つか
- 「ホスティングの決定」で比べた条件（費用・広告の余地・オンデマンド再検証・Next.js 16・手間）に、実測で分かったことを足して比べ直す
  - Cache Components が載せ先で動くか（OpenNext の Cloudflare 版では壊れた。OpenNext on AWS では確かめていない）
  - `next/og` の CPU 時間・実行時間
  - 上限を超えたときに止まるか、課金されるか（Cloudflare の R2 は課金される）
- dev と prod の分け方、PR ごとのプレビュー、今の Vercel と DNS の扱い（「ホスティングの決定」で決めたことのうち、載せ先が変わっても残るもの）
- ADR 0010 を改めるか、新しい ADR にするか

## Resolution（2026-11-09）

### 決めたこと

- **比べる物差し**（「ホスティングの決定」の条件を改めた）：
  - **費用**：今は $0。広告を入れても赤字にしないため、**広告を入れたあとも固定費なしで動かせる**ことを条件にする。固定費は、広告の収入で払える見込みが立ってから考える。月 $5 の Workers Paid と、広告を入れたら月 $20 の Pro に上げる Vercel Hobby は、これで外れる。
  - **使った分だけの請求**：受け入れる（「超えたら止まる」は条件にしない）。バックエンドの AWS もすでに従量課金で、フロントだけ止まる仕組みにこだわっても全体の危険はあまり減らないため。予算のアラートで気づけるようにする。
  - **Cache Components**：必須ではない。キャッシュの要件（60 秒ごとの作り直しと、投稿後の作り直し）は従来の書き方（`export const revalidate`）でも満たせるため。同じくらいの候補なら、動くほうを選ぶ決め手にする。
  - **手間**：書く量と保守の負担は少ないほうがよい。AWS の学びはバックエンドの Terraform ですでに十分あり、OpenNext の出力を追いかける Terraform は、学びより保守の負担が大きいため。
- **フロントは Netlify の Free プランに載せる（条件付き）**。中身は OpenNext の Netlify 版で、Netlify が保守している。
  - 理由：物差しをすべて満たす唯一の候補。$0 で、超えると課金されずに止まる（契約書 4.1）。Free でも商用可で、契約書と利用規定に広告の禁止はない。ISR・オンデマンド再検証・Cache Components が公式の対応表で "Full Support"。CPU 時間の 10 ms のような上限がない。
  - **条件付き**：前回は公式の記述だけで決めて実測で覆ったので、「[Netlify Free の試作](12-netlify-prototype.md)」で確かめてから確定する。
  - 外した候補：
    - Vercel Hobby：広告を入れたら Pro（月 $20）で、物差しに合わない。
    - Workers Paid：月 $5 の固定費。使いすぎを止める上限もない。Cache Components は壊れたまま。
    - OpenNext on AWS（Terraform）：OpenNext v4 に対応した Terraform のモジュールがなく、書く量が最も多い。
    - OpenNext on AWS（SST）：書く量は減るが、SST の更新が 2026-07 以降ほぼ止まっている。既定の OpenNext が古く、Next 16 の不具合も残っている。
    - Cloud Run：止まるたびに ISR のキャッシュが消える。3 つ目のクラウドになる。
  - 気をつける点：
    - 月 300 クレジットを、本番のデプロイ（1 回 15）・転送量（1 GB で 20）・リクエスト（1 万件で 2）で分け合う。使い切るとアカウントの全サイトが月末まで止まる。
    - 関数は米国（オハイオ）で動き、Free では変えられない。ISR のページは CDN から返し、人によって違う部分はブラウザから API を直接呼ぶので、影響は作り直しのときくらいと見込む。
    - 契約書 5.1 で、Free のサイトは予告なしに止められうる（稼働の保証なし）。個人のサービスなので受け入れる。
- **試作で駄目だったときの行き先**：
  - Cache Components だけ駄目 → Netlify のまま、従来の書き方にする。
  - `next/og` だけ駄目 → Netlify のまま、OG 画像の作り方で対処する（「OG 画像・sitemap・`generateMetadata`」）。
  - ISR や `revalidateTag` が駄目 → OpenNext on AWS（Terraform）。
  - Netlify に止められたとき → OpenNext on AWS（Terraform）。アプリは Next.js の普通の書き方なので、コードはほぼそのまま移せる見込み。
  - クレジットの減り方が想定より大きい → そのときに考える。
- **dev と prod**：同じ Netlify のサイトの中で分ける。
  - prod：`main` の本番のデプロイ（`www.sekirepo.com`）。
  - dev：`develop` のブランチデプロイ（`www-dev.sekirepo.com`）。
  - 別のサイトにしない理由：dev のデプロイも 1 回 15 クレジットの本番のデプロイとして数えられるため。ブランチデプロイはクレジットを使わない。
  - サイトは Netlify の画面で一度だけ作り、ビルドの設定は `frontend/netlify.toml` でリポジトリに置く。
  - ブランチデプロイに独自のサブドメインを付けられない（Netlify の DNS が要る）と試作でわかったら、試作の結果を見て決め直す。
- **PR ごとのプレビュー**：今は使わない（「ホスティングの決定」と同じ理由。URL が公開になり、URL が増えるたびに CORS と Supabase のリダイレクト先に許可を足すことになる）。
- **DNS は Cloudflare のまま**：Cloudflare は DNS、Netlify はフロント、AWS は API と画像、Supabase は認証、と役目で分ける。
  - DNS を Netlify に寄せると、バックエンドの Terraform（Cloudflare に書く前提）を作り直すことになる。Netlify から離れるときも、DNS ごと引っ越すことになる。
  - Route 53 は 1 ゾーン月 $0.50 の固定費がかかる。
  - DNS を載せ先から切り離しておけば、載せ先を替えるときは行き先を書き換えるだけで済む。
- **今の Vercel と DNS**：
  - 新しいフロントに切り替える日までは Vercel をそのまま動かす。
  - 切り替えの日に、`dns/` の `www` の CNAME の行き先を Netlify のサイトに変え、ルートの A（Vercel）を消す。
  - ルートの `sekirepo.com` は、プロキシをオンにしたダミーの A（`192.0.2.1`）と Cloudflare の Redirect Rule で、`https://www.sekirepo.com/...` に 301 で転送する（「ホスティングの決定」から変えない）。
  - `www` と `www-dev` は Cloudflare のプロキシをオフにする見込み（Netlify 自身が CDN で、証明書も Netlify が発行するため。Netlify の推奨は試作で確かめる）。
  - Vercel のプロジェクトは、切り替えて数日問題がなければ消す。
- **Cloudflare のアカウント**（`choko.mn0516@gmail.com`）は DNS で使うので残す。R2・D1・Durable Objects は使わなくなる。支払い方法は登録したままでよい（使わなければ請求は起きない）。
- **ADR**：0010 は取り消しのまま残す。試作で確かめてから、新しい ADR 0011（Netlify Free）を書く。前回は条件付きのまま ADR を書いて、取り消しを書き足すことになったため。

### 書いたもの

- このチケット
- 調査：[docs/research/frontend-hosting-recheck.md](../../../docs/research/frontend-hosting-recheck.md)（Netlify・OpenNext on AWS と Cache Components・SST・Workers Paid・Vercel Hobby・Cloud Run。7 章に Netlify の契約書と利用規定）
- 新しいチケット「[Netlify Free の試作](12-netlify-prototype.md)」
- 「ホスティングの決定」の補足を受けた先（「ページと URL の一覧」「投稿直後の一覧への反映」、バックエンド＋インフラの「Terraform の構成」「DNS の移行と証明書の計画」）に、新しい載せ先の注記を入れた

### 申し送り

- 「[Netlify Free の試作](12-netlify-prototype.md)」へ：上の物差しと、駄目だったときの行き先。
- 「[ページと URL の一覧](04-pages-and-urls.md)」へ：Cache Components で書くかは、試作の結果しだい。
- 「[投稿直後の一覧への反映](06-post-and-revalidation.md)」へ：オンデマンド再検証を使っても、D1 のような部品は要らない（Netlify が持つ）。`revalidateTag` が効くかは試作で確かめる。
- CI/CD のマップへ：フロントのデプロイは Netlify の Git 連携（`main` と `develop` への push でビルドとデプロイ）が既定。GitHub Actions から行うかはそちらで決める。本番のデプロイは 1 回 15 クレジットなので、`main` への反映の回数に気をつける。

改訂（「[Netlify Free の試作](12-netlify-prototype.md)」で、2026-11-09）：Netlify Free で確定し、ADR 0011 を書いた。dev の `www-dev.sekirepo.com` は、DNS が Cloudflare にあるとブランチデプロイに付けられないので、`develop--<サイト名>.netlify.app` のままにした。`www` の Cloudflare のプロキシはオフ（Netlify の推奨）。

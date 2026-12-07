# 日本語 IME でのコンボボックスの確認

Type: prototype
Status: resolved（2026-12-04）
Blocked by: 06

## Question

アイドルと公演名の入力に使うコンボボックスが、日本語の入力で困らずに使えるかを、実機で触って確かめる。問題があれば、コンボボックスだけ別のやり方（React Aria の ComboBox、自分で書く、など）にするかを決める。

- 試作：Base UI の Autocomplete（公演名のような自由入力）と Combobox（アイドルのように候補から選ぶ）を、捨てる前提のページに置く（`prototype/<名前>` ブランチ。`develop` にはマージしない）
- 確かめる端末：iPhone の Safari と Android の Chrome（2026-12-04 に Mac の Safari を外した）。iPhone の Chrome は、Safari と同じ WebKit で動く見込みなので確かめない（推測。Apple の審査ガイドラインで iPhone のブラウザは WebKit を使う決まりがあるため）。Android は、Base UI が Android だけ変換中の絞り込みを止めない作りで、いちばん不具合が出やすいので必ず確かめる
- 確かめること
  - 変換を確定する Enter で、候補が勝手に選ばれない
  - 変換中のひらがな（例「のぎ」）で「該当なし」が出ない
  - 変換中に候補をタップしたとき、確定前の文字が残らない（Base UI #5574）
  - 読み上げ（iPhone の VoiceOver）で候補の数と選んだ候補がわかる

補足（「[UI ライブラリとアイコン・トーストの決定](06-ui-library-decision.md)」から）：土台は Base UI に決めた。Base UI はコードの上では確定の Enter を無視し、変換中は絞り込みを止める（Android は除く）。調査の 4.2 章（[ui-libraries.md](../../../docs/research/ui-libraries.md)）も見る。React Aria にも Safari で変換を Esc で取り消すとダイアログが閉じる不具合（#11025）がある。

投稿フローの操作（アイドルの追加、公演名の書き方をそろえる誘導）は、この結果を踏まえて決める。

試作：`prototype/ime-combobox` ブランチの `/prototype/ime-combobox`（`?lib=base` が Base UI 1.9.0、`?lib=aria` が比べるための React Aria 1.22.1）。入力のイベント（keydown・composition・beforeinput）と、部品が外に伝えた値を画面のログに出す。

## Answer

### 決めたこと

- **実機での確認は後回しにし、全部できあがった最後（prod に切り替える前）にまとめて行う**（2026-12-04 にユーザーが決定）。試作のページは作ったが、実機では触っていない。
- それまでは、**アイドル・公演名の入力は Base UI のまま進める（暫定）**。アイドルは Combobox、公演名は Autocomplete。
  - 理由：困るのはコンボボックスだけで、結果が悪くても差し替えはその部品 1 つで済む（「[UI ライブラリとアイコン・トーストの決定](06-ui-library-decision.md)」と同じ考え）。コードを読んだ範囲では、Base UI は確定の Enter を無視し、変換中は絞り込みを止める（Android は除く）。
  - 後で差し替えやすいように、コンボボックスは自分の部品で包み、画面からは Base UI を直接使わない。
- 試作は `prototype/ime-combobox` ブランチ（`62f662e`）に残す。最後の確認では、これをそのまま実機で開けばよい。開き方は、`frontend/` で `npx next dev -H 0.0.0.0 -p 3100` を打ち、同じ Wi-Fi のスマホから `http://<Mac の IP>:3100/prototype/ime-combobox` を開く（`next.config.ts` の `allowedDevOrigins` を Mac の IP に直す）。確かめることは上の「Question」の 4 つ。

### 他のチケットへ

- メタマップの「prod の切り替えの準備」に、実機での確認を足した。
- 投稿フローの操作は、この確認を待たずに決めてよい。

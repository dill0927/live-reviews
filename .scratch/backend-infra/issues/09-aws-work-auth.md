# 作業用の AWS 認証

Type: grilling
Status: resolved
Blocked by: 03, 06

## Question

普段の作業（Terraform・AWS CLI）で使う AWS の認証を、IAM Identity Center にするか `aws login` などにするかを決め、同じセッションで用意する。ルートユーザーを日常的に使わないためのもの。GitHub Actions の OIDC ロールは CI/CD のマップで扱う。

## Answer

2026-10-26 に決めて、用意した。

- **方式**：IAM ユーザーを 1 人作り、そのユーザーで `aws login` する。Identity Center は Organizations を有効にして管理アカウントにする必要があり、1 人・1 アカウントでは手順が増えるだけなので使わない（アカウントを分けたくなったら改めて検討する）。長期のアクセスキーは作らない。
- **ユーザー**：`mi-noda`（人の名前にして、CI のロールの操作と CloudTrail で見分けられるようにする）。コンソールへのアクセスあり。
- **権限**：`AdministratorAccess` と `SignInLocalDevelopmentAccess`。Terraform が Lambda の実行ロールなどの IAM ロールを作るので、権限を絞っても守りの効果は薄い。守りは MFA と、セッションが短いこと（最長 12 時間）で確保する。
- **MFA**：パスキー。
- **ルート**：請求・アカウント設定などのルート専用の操作だけに使い、管理画面から操作する。プロファイル `sekirepo-root` は削除した。
- **プロファイル**：`sekirepo`（`~/.aws/config`）、`region = ap-northeast-1`。dev と prod は同じアカウントなので 1 つで足り、環境は Terraform の `environments/dev`・`prod` で分ける。ローカルでは `AWS_PROFILE=sekirepo` で渡し、Terraform のコードには `profile` を書かない（CI は OIDC で認証するため）。us-east-1 はプロバイダーの `region` で指定する。`~/.zshrc` に `export AWS_PROFILE=sekirepo` を書くかは任意。
- **確認**：`aws sts get-caller-identity --profile sekirepo` が `arn:aws:iam::<アカウントID>:user/mi-noda` を返し、プロファイルのリージョンは `ap-northeast-1`。
- **気づいたこと**：ルートでサインインしたままのブラウザでは、IAM ユーザーのサインイン URL を開いてもルートのコンソールが開く。先にサインアウトする。`aws login` も同じブラウザを使うので、ルートのセッションを残したままだとルートの認証でプロファイルができる恐れがある。
- **申し送り**：「画像変換の Lambda のメモリ設定の実測」は、このプロファイルで AWS にリソースを作る。

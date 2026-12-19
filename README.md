# 貯金のおうち

今月の利用限度を決める、家族で共有する家計簿（PWA）です。その月に使っていい額を1つ決めると、限度に対してあといくら使えるかを数えます。収入は記録しません。

- **ちょきん**：今月の利用限度のこり、今日あといくら使えるか、このままのペースだと月末に限度をいくら余らせるか
- **きろく**：月の暦。升には、その日の分に対してどれだけ使ったかが満ち、使わなかった日には丸が付く。日を押すとその日の記録、カテゴリーを押すとそのカテゴリーの記録。行を押して直す・削除（元に戻せる）。過去の日を選んで、その日付で記録もできる。日ごとにメモ（旅行・帰省など）を残せる
- **あゆみ**：これまでに限度に対して余らせたお金（実際の貯金額ではありません）、月ごとの結果（利用限度を決めた月から数える）、この12ヶ月の使ったお金の推移
- **特別費**：車検・結婚式などは印を付けて記録すると、利用限度には数えず別に表示します
- **記録する**：どの画面でも右下から。テンキーで金額、カテゴリーを押すだけ。レシートの写真から読み取りも（Gemini、API キーは各自の端末に保存）
- **固定費**：家賃・サブスクなどを登録すると、毎月自動で記録
- **お知らせ**：その日に記録がなければ夜にお知らせ（Web Push）

Firebase のデータは v1・v2 と同じ場所をそのまま使います（足したのは `budgets/{familyId}/plans`・`budgets/{familyId}/limits`・`budgets/{familyId}/notes` と、支出の `isSpecial` だけ。データベースのルールは変えていません）。前の版の計画（手取り・貯めたい額）しかない月は、利用限度＝手取り−貯めたい額として読み替えます。

[fukicycle/app-template](https://github.com/fukicycle/app-template) から作り、デザインは [fukicycle/design](https://github.com/fukicycle/design) v0.5.0 を使っています。共通の仕組み（設定・通知・新しい版の知らせ方・公開の手順）は雛形の README のとおりです。

## 開発

```bash
npm install
npm run dev     # http://localhost:5173
npm run test
npm run lint
npm run build
```

## 公開（Cloudflare）

公開先は **https://chokin.kotli-sharp.jp** です（`wrangler.jsonc` の `routes`。kotli-sharp.jp の DNS は Cloudflare で管理しているので、公開時に DNS レコードと証明書が自動で作られます）。

タグを打ったときだけ公開します（`.github/workflows/deploy.yml`）。

1. `package.json` の `version` を上げ、`RELEASE_NOTES.md` に同じ版を書く
2. `master` にマージする
3. そのコミットに `v3.0.0` のようなタグを打って push する

初回だけ必要なこと：

- リポジトリの Secrets に `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を登録する
- Firebase コンソール ＞ Authentication ＞ 設定 ＞ 承認済みドメイン に `chokin.kotli-sharp.jp` を足す（足さないと Google でログインできない）
- `firebase deploy --only database` でデータベースのルール（`database.rules.json`）を反映する

入力忘れのお知らせは `daily-reminder.yml` が毎晩動きます（Secrets：`FIREBASE_SERVICE_ACCOUNT`・`VAPID_PUBLIC_KEY`・`VAPID_PRIVATE_KEY`。v1 と同じ）。

## ライセンス

© 2025-2026 Fuki Sato

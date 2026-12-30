# ボウリング ラボ — サービスとしての運用

複数のプロショップが、自分の店のアカウントとデータで使うための構成です。
同じアプリ（index.html と js/）を、静的ファイルとして開いたときは今まで通りすべて端末内で動きます（ローカル版）。
サーバー（server/）から配信したときはサービス版として動きます。

## 1. 構成

```
ブラウザ（店のPC・タブレット・スマホ）
   │  HTTPS（Caddy が Let's Encrypt の証明書を自動で取得・更新）
   ▼
Caddy（compose.yaml の caddy）── http:// は https:// へ転送、HSTS
   │  http（Docker の内部ネットワークだけ）
   ▼
lab（Node 22、npm パッケージなし：node:http / node:sqlite / node:crypto）
   │
   ▼
/data/lab.sqlite（SQLite・WAL）と /data/backups/（毎日のバックアップ）
```

| 項目 | 内容 |
|---|---|
| 店舗の分離 | 1 つのデータベースで、すべての行に店舗を持たせる（マルチテナント）。API は必ずサインイン中の店舗で絞り込む。ほかの店舗の ID を指定しても届かない（tests/server.test.js で確認） |
| アカウント | 店舗ごとに管理者とスタッフ。権限の確認はサーバー側で行う。画面の表示は補助 |
| 個人情報の置き場所 | サーバーだけ。サービス版のブラウザは、サインイン中のデータをメモリに持つ。端末の localStorage にお客様の情報を書かない。サインアウトで消える |
| 同期 | 変更は 0.4 秒以内にサーバーへ送る。ほかの端末の変更は 15 秒ごとと、タブに戻ったときに取り込む。記録ごとに版番号を持つ。2 台が同じ記録を変えたときは先に届いた方を残し、後の端末にはその内容を表示して知らせる |
| 通信が切れたとき | 右上に「未保存・再接続中」と出して再送を続ける（最大 60 秒間隔）。未送信のままページを閉じようとすると確認が出る |

ファイル

- `server/index.js` 起動・毎日のバックアップ・期限切れの後片付け
- `server/app.js` API と静的ファイル
- `server/db.js` スキーマ
- `server/cli.js` 運営者用ツール
- `js/service.js` ブラウザ側（サインイン・同期）
- `Dockerfile` / `compose.yaml` / `deploy/Caddyfile` / `.env.example`

## 2. はじめて立ち上げる

必要なもの

- Docker が動くサーバー（1 vCPU・1 GB で足ります）
- ドメイン（例 `lab.example.com`）。A/AAAA レコードをそのサーバーに向けておく
- ポート 80 と 443 を外から開けておく（証明書の取得に 80 番も使います）

```sh
git clone … && cd DrillLayout-3Dmodel
cp .env.example .env        # DOMAIN などを書き換える
docker compose up -d --build
docker compose ps           # lab が (healthy) になれば起動完了
# 最初の店舗を作る（SIGNUP=closed のとき）
docker compose exec lab node --disable-warning=ExperimentalWarning server/cli.js shop:create aoi-bowl "あおいボウル" 店長 'はじめのパスワード'
```

`https://<DOMAIN>/` を開き、店舗 ID・名前・パスワードでサインインします。
スタッフのアカウントは、管理者が「管理者ページ」で作ります。

手元で試すだけなら、Docker なしで `npm run dev` を実行して http://localhost:8080 を開きます。
このとき HTTP のままで、店舗の登録は誰でもできます。

## 3. 設定（.env）

| 変数 | 既定 | 意味 |
|---|---|---|
| `DOMAIN` | — | 公開するホスト名。Caddy の証明書と、サーバーが受け付ける Origin（`PUBLIC_ORIGIN=https://DOMAIN`）に使う |
| `SIGNUP` | `closed` | 店舗の登録方法。`closed` は運営者が CLI で作る。`code` は `SIGNUP_CODE` を知っている店が自分で登録する。`open` は誰でも登録できる |
| `SIGNUP_CODE` | — | `SIGNUP=code` のときの登録コード |
| `BACKUP_HOUR` / `BACKUP_KEEP` | 3 / 14 | 毎日のバックアップの時刻（`TZ` の時刻）と、残す日数 |
| `TZ` | Asia/Tokyo | 時刻の表示とバックアップの時刻 |
| `COOKIE_SECURE` | 1 | 0 にすると HTTP でもサインインできる。手元の確認専用 |
| `TRUST_PROXY` | 1（Docker） | 接続元の IP を X-Forwarded-For から取る。前に Caddy があるときだけ 1 にする |

## 4. セキュリティの方針

| 対策 | 実装 |
|---|---|
| 通信の暗号化 | HTTPS のみ。HTTP は 308 で HTTPS へ転送。`Strict-Transport-Security: max-age=31536000` |
| パスワード | PBKDF2-SHA-256、21 万回、ソルトはアカウントごと。平文は保存しない。管理者は 8 文字以上、スタッフは 4 文字以上 |
| サインインの失敗 | 5 回続けて間違えるとそのアカウントを 30 秒止める。同じ IP からのサインインの試行は 15 分に 30 回まで。失敗の理由（店舗・名前・パスワードのどれか）は伝えない |
| セッション | 推測できない 256 ビットのトークン。Cookie は `HttpOnly; SameSite=Strict; Secure`。データベースにはトークンの SHA-256 だけを置く。無操作で切れる時間は店舗の設定（既定 30 分）、どれだけ使っていても 12 時間で切れる。パスワードを変えるとほかの端末のセッションを終わらせる。アカウントや店舗を止めると、その時点で切れる |
| 管理者モード | 管理者のアカウントでも、管理者ページに入るにはパスワードをもう一度入れる。10 分操作がないと閉じる。アカウントの管理、店舗の設定、全データの書き出し・読み込み、操作の記録は、管理者モードの間だけサーバーが受け付ける |
| 権限 | お客様の削除・ボールの削除は管理者だけ（中身が空の記録は除く）。管理者の API はスタッフには 403。最後の管理者は消せない・降格できない |
| CSRF | 変更の要求には `X-Lab: 1` ヘッダーを必須にし、Origin が自分のサイトでなければ拒否する。Cookie は SameSite=Strict |
| XSS とその他のヘッダー | Content-Security-Policy でスクリプトを自サイトと、ハッシュで指定したインラインだけに限る。`frame-ancestors 'none'`・`X-Frame-Options: DENY`・`nosniff`・`Referrer-Policy: no-referrer`・`Cross-Origin-Opener-Policy`・`Permissions-Policy` |
| 配信するファイル | 許可した一覧だけ（index.html と css/・js/・vendor/ など）。server/、tests/、データ、隠しファイル、`..` を含むパスは 404 |
| 入力 | 記録の種類・ID の形式・1 件 1 MB・1 回 8 MB（読み込みは 64 MB）・1 回 5000 件までに制限 |
| 操作の記録 | サインイン、失敗によるロック、アカウントの変更、お客様の削除、書き出し・読み込み、管理者ページへの出入りを、日時・名前・IP で残す。管理者ページの「操作の記録」で見られる |
| 実行環境 | コンテナは root ではなく node ユーザーで動く。依存パッケージはない（更新が必要なのは Node と Caddy のイメージだけ） |

## 5. バックアップと復元

- サーバーは毎日 `BACKUP_HOUR` 時に `/data/backups/lab-YYYYMMDD.sqlite` を作ります（`VACUUM INTO` による一貫したコピー）。`BACKUP_KEEP` 日分を残します。
- 手動のバックアップは次のとおりです。
  ```sh
  docker compose exec lab node --disable-warning=ExperimentalWarning server/cli.js backup /data/backups/manual.sqlite
  ```
- **サーバーの外にも保存してください。** バックアップは同じボリュームにあるので、ディスクが壊れると一緒に失われます。例えば次のコマンドで取り出し、暗号化して別の場所（別のクラウドのストレージなど）へ送ります。
  ```sh
  docker compose cp lab:/data/backups ./backups
  ```
- 復元の手順は次のとおりです（この手順で戻ることを確認済み）。
  ```sh
  docker compose stop lab
  docker compose run --rm --no-deps lab sh -c 'cp /data/backups/lab-20270101.sqlite /data/lab.sqlite && rm -f /data/lab.sqlite-wal /data/lab.sqlite-shm'
  docker compose start lab
  ```
- 店舗ごとの書き出し（JSON）は、各店の管理者が管理者ページの「データ」から行えます。

## 6. 運営者用ツール

`docker compose exec lab node --disable-warning=ExperimentalWarning server/cli.js <コマンド>` で実行します。

| コマンド | 用途 |
|---|---|
| `shop:create <店舗ID> <店名> <管理者名> <パスワード>` | 店舗と最初の管理者を作る |
| `shop:list` | 店舗の一覧（アカウント数・お客様数・状態） |
| `shop:disable <店舗ID>` / `shop:enable <店舗ID>` | 店舗を止める（全員のセッションが切れ、サインインできなくなる）・再開する |
| `user:reset <店舗ID> <名前> <新しいパスワード>` | 管理者がパスワードを忘れて店舗に入れないとき。ロックも解除する |
| `backup <ファイル>` | その場でバックアップ |

運営者の操作も、その店舗の操作の記録に「運営者」として残ります。

## 7. 監視と更新

- 死活監視は `GET https://<DOMAIN>/api/health` が `{"ok":true}` を返すかで見ます。コンテナにも HEALTHCHECK を入れてあります。
- ログは `docker compose logs -f` で見ます。毎日のバックアップの成否もここに出ます。
- 更新の手順は次のとおりです。
  1. `git pull` を実行する。
  2. 念のため、上の手動バックアップを取る。
  3. `docker compose up -d --build` を実行する。
  
  セッションはデータベースにあるので、更新しても店の人はサインインし直さなくて済みます。
- Node と Caddy のセキュリティ更新は、ベースイメージを取り直して反映します（`docker compose build --pull && docker compose up -d`）。月に一度を目安にしてください。

## 8. 規模と限界

- 1 台のサーバーと 1 つの SQLite で動かす前提です。プロショップ数十店・同時に数百人程度までは十分です。それを超えるときは、データベースを PostgreSQL などに移し、アプリを複数台にする必要があります（API の形はそのままでよい）。
- 同期は 15 秒ごとの取得なので、ほかの端末の変更は最大 15 秒遅れて表示されます。
- 「軌道予測」の計算はブラウザで行います。サーバーの負荷にはなりません。
- 2 要素認証、パスワードの再設定メール、課金は入っていません。必要になったら追加します。

## 9. 個人情報の取り扱い（個人情報保護法）

このサービスで扱うお客様の氏名・ふりがな・電話・メール・手の採寸は個人情報です。
役割は次のとおりで、法律上の扱いは役割によって変わります。

- **各店舗**：お客様から情報を取得し、利用する事業者（個人情報取扱事業者）。
- **運営者**：店舗からデータを預かる立場。

運営者はデータベースとバックアップに触れられるので、データを「取り扱わない」クラウドとは言えません。
このため、店舗から運営者への「委託」として扱うのが妥当です（個人情報保護委員会 Q&A 7-53 の考え方）。

運営者がすること

- 店舗と、委託の範囲・安全管理・再委託・事故時の連絡・契約終了時のデータ削除を定めた**利用規約（データ処理の条件）**を結ぶ。店舗には委託先を監督する義務があるので、その材料として本書の第 4 章・第 5 章を示す。
- 安全管理措置をとる。
  - 技術的な措置：第 4 章。
  - 組織的な措置：データベースに触れる人を限る、サーバーへのログインは鍵認証にする、作業を記録する。
  - 物理的な措置：信頼できるデータセンターを使う。
- 外国にあるサーバー（海外リージョンのクラウドなど）を使う場合は、その国の名前を店舗に知らせる。店舗は、それを本人に説明できるようにしておく。国内のリージョンを選ぶのが簡単です。
- 漏えいが起きた、またはそのおそれがあるときは、すぐに店舗に知らせる。次の場合は個人情報保護委員会への報告と本人への通知が必要です。
  - 不正アクセスなど、不正の目的によるおそれがあるもの（人数にかかわらず）。
  - 本人が 1,000 人を超えるもの。
  
  速報はおおむね 3〜5 日以内、確報は 30 日以内（不正の目的によるものは 60 日以内）。委託先は委託元に通知することで報告に代えられる場合があります。どちらが報告するかを規約で決めておいてください。
- 契約が終わったら、その店舗のデータを書き出して渡し、データベースから消す。バックアップからは保存期間が過ぎると消える。

各店舗がすること

- お客様に利用目的を示す。例：「ボールのドリル・レイアウトの作成と、その後のご提案のため」。店頭の掲示かプライバシーポリシーで示す。
- スタッフのアカウントを人ごとに分け、辞めた人のアカウントは止める。
- 書き出したファイルは個人情報なので、保管と廃棄に気をつける。

上の内容は設計上の整理です。
規約とプライバシーポリシーの文面は、公開前に専門家に確認してもらってください。

## 参考

- OWASP Session Management Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- OWASP Authentication Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- OWASP Cross-Site Request Forgery Prevention Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- OWASP Password Storage Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- Node.js `node:sqlite` — https://nodejs.org/api/sqlite.html
- Caddy Automatic HTTPS — https://caddyserver.com/docs/automatic-https
- 個人情報保護委員会 Q&A 7-53（クラウドサービスの利用と提供・委託）— https://www.ppc.go.jp/all_faq_index/faq1-q7-53/
- 個人情報保護委員会 Q&A 6-22 — https://www.ppc.go.jp/all_faq_index/faq1-q6-22_
- 個人情報保護委員会「漏えい等報告について」— https://www.ppc.go.jp/personalinfo/legal/leakAction

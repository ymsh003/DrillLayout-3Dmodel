# メーカー値（RG・ΔRG）の更新

ボールのメーカー値は `js/data/ball-spec-catalog.js` に入っています。USBC公認ボールの一覧は `js/data/usbc-approved-ball-catalog.js` です。どちらも `tools/ball-specs/update.js` で、メーカー公式サイトと USBC から作り直します。

## 取得元

| 取得元 | ブランド | 読み方 |
|---|---|---|
| www.stormbowling.com | Storm / Roto Grip / 900 Global | ボール一覧の全ページと、カタログにある製品ページ。`Radius of Gyration`・`Differential`・`PSA`（中間Diff）と、その重さ。robots.txt の 10 秒間隔を守ります |
| brunswickbowling.com / dv8bowling.com / radicalbowling.com | Brunswick / DV8 / Radical | サイトマップの全ボール（現行・引退）。製品ページの「Core Numbers」表（重さごとの RG・DIFF・ASY）と「Spec Table」 |
| hammerbowling.com / trackbowling.com / columbia300.com / ebonite.com | Hammer / Track / Columbia 300 / Ebonite | `/products.json`。Hammer は説明文の「RG / DIFF / ASY」の行、ほかは製品ページの「Core Numbers」表 |
| bowl.com | USBC Approved Ball List | 公式PDFを `pdftotext -layout` で文字にして、メーカー・ボール名・公認日を読みます |

Motiv は公式サイトが自動取得を拒否する（HTTP 403）ため、対象にしていません。必要な場合は `tools/ball-specs/overrides.json` に出典つきで手入力します。

## ボールの公式画像

製品ページの公式画像の **URL だけ** を記録します（`image`）。Storm は og:image、Shopify は商品画像、Brunswick 系は og:image です。画像そのものは保存も同梱もせず、アプリはメーカーのサーバーから直接読み込みます。

- 受け付けるのは、メーカー自身の画像サーバー（`lib/image.js` の一覧）の https の PNG・JPEG・WebP だけです。
- サービス版のコンテンツセキュリティポリシーは、これらのホストの画像だけを許可しています（`server/app.js`）。
- 画像がないとき・読み込めないとき（オフライン、引退して製品ページがないボール、外部画像をすべて禁止している claude.ai のアーティファクト）は、点線の空の円（画像なし）を表示します。ボールの絵を描いて代わりにすることはしません。

## 頑健にするしくみ

- **検証**：取り込む前に、すべての値を確かめます（`lib/validate.js`）。
  - RG 2.30–2.95、Diff 0–0.080、中間Diff 0–0.040、重さ 6–16 lb の範囲外の値は捨てます。
  - USBC の上限（13 lb 以上で RG 2.447–2.813″、Diff ≤ 0.060″）を超える値は、注意として残します。
  - コア名などの欄に説明文が混ざったものは、その欄だけ捨てます。
- **最後に正しかった値を保つ**（`lib/merge.js`）
  - ボールは削除しません。引退したボールも、お客様が持っている限り必要だからです。
  - 新しいページにない重さの値は、前回の値を残します。
  - 取得できなかったページや取得元は、前回の値のままです。
- **表記ゆれと色違い**
  - 大文字・小文字、記号、「II」と「2」の違いは同じボールとして扱います。
  - USBC 一覧の色違い（例：「Hustle (SNY) Salmon/Navy/Yellow」）は、基本モデル（「Hustle」）の値を使います。
  - 色の名前だけの末尾を外して照合します。「Black Widow Toxin Pearl Red/Black」は「Black Widow Toxin Pearl」として照合し、「Black Widow Toxin」と混同しません。
- **出典と確認日**：各ボールに出典URL（`sourceUrl`）、初めて取り込んだ日（`firstSeen`）、最後に公式ページで確認した日（`checked`）を記録します。
- **異常の検知**：取得元ごとの件数を前回と比べます。0 件や半分未満なら `failed`・`suspect` とし、`--strict` で終了コード 1 にします。
  - USBC 一覧は、前回の 9 割未満の件数なら書き換えません。
- **手動の訂正**：`tools/ball-specs/overrides.json` に、理由（`reason`）と出典（`source`）つきで書きます。取得した値より優先します。
- **礼儀**
  - robots.txt に従います（Disallow、Crawl-delay）。
  - 1 ホストにつき同時に 1 リクエストで、最低 1.5 秒の間隔をあけます。
  - 429 と 5xx は間をあけて再試行します。

## 実行

```sh
npm run specs                         # すべて（ネットワークに出られる環境で）
npm run specs -- --only=shopify       # 一部だけ（storm, brunswick, shopify, usbc）
npm run specs -- --cache=.cache/specs # 取得したページを保存（次回 --offline で再現）
npm run specs -- --dry-run            # 書き込まずに報告だけ
```

- 結果は画面に Markdown で出ます。`tools/ball-specs/last-run.json` には、追加・変更・除外・注意が残ります。
- Node のプロキシ設定は `NODE_USE_ENV_PROXY=1` です（`npm run specs` に含めています）。
- USBC 一覧の読み込みには `pdftotext`（poppler-utils）が必要です。

## 自動更新（GitHub Actions）

`.github/workflows/ball-specs.yml` が毎週火曜 4:17（日本時間）に動きます。

1. 更新ツールを実行します。
2. 新しいデータでテストを回します。カタログ全件が検証を通ることも、テストの一つです。
3. データが変わっていたら、`data/ball-specs-日付` ブランチに変更を入れ、報告つきのプルリクエストを作ります。
   - リポジトリの設定で「GitHub Actions によるプルリクエストの作成」を許可しておく必要があります。
4. 取得元の失敗があれば、実行を失敗にして知らせます。

変更は、人がプルリクエストで確かめてから取り込みます。サービス版は、取り込んだあとに通常の更新手順（docs/SERVICE.md）で反映します。

## テスト

`tests/ball-specs.test.js` は、公式ページから必要な部分だけを切り出した保存ページ（`tests/fixtures/ball-specs/`）で、次を確かめます。

- 各取得元の読み取り
- 検証
- 統合
- robots.txt の扱い
- 色違いの照合
- 同梱カタログの全件検証

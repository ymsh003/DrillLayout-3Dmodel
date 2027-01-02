# 手元のパソコンでサーバーを動かす

スタッフの画面とお客様アプリを、サーバー版と同じ仕組みで手元のパソコンで動かします。
ふつうのブラウザで開くので、お客様アプリ（メールのコードでサインイン・登録・パスキー）もそのまま触れます。
メールは実際には送らず、画面で見られる「届いたメール」に記録されます。

## 1. 用意するもの

- **Node.js 22.5 以上**（https://nodejs.org/ja の「LTS」で入ります）。
  入っているかは、ターミナル（Windows は「ターミナル」または「PowerShell」）で次を打って確かめます。
  ```
  node -v
  ```
  `v22.5.0` 以上（`v24.x` なども可）が出れば大丈夫です。
- このリポジトリのファイル一式。
  - git を使う場合：
    ```
    git clone https://github.com/ymsh003/DrillLayout-3Dmodel.git
    cd DrillLayout-3Dmodel
    git checkout claude/youthful-davinci-vqwmma
    ```
  - git を使わない場合：GitHub のリポジトリでブランチ `claude/youthful-davinci-vqwmma` を選び、「Code」→「Download ZIP」で落として展開し、そのフォルダをターミナルで開きます。

ほかのライブラリは使っていないので、`npm install` はいりません。

## 2. 起動する

リポジトリのフォルダで次を打ちます。

```
npm run testenv
```

次のように出れば起動しています。終了は `Ctrl + C` です。

```
テスト環境を起動しました（終了は Ctrl+C）

  スタッフの画面   http://localhost:8080/
                   店舗 ID demo ／ 店長・demo-master（管理者）／ スタッフ・demo-staff
  お客様アプリ     http://localhost:8080/?app=customer
  届いたメール     http://localhost:8080/dev/mail
```

ポート 8080 がほかで使われているときは、番号を変えて起動します（Windows の PowerShell は `$env:PORT=9000; npm run testenv`）。

```
PORT=9000 npm run testenv
```

## 3. 触ってみる

**スタッフの画面**（http://localhost:8080/）

- 店舗 ID `demo`、名前 `店長`、パスワード `demo-master` でサインインします（管理者）。スタッフは `スタッフ`／`demo-staff`。
- デモ店には架空のお客様が 2 人（見本 太郎、試験 花子）とボールが入っています。
- 新しい店舗を登録することもできます（登録コードなし）。

**お客様アプリ**（http://localhost:8080/?app=customer）

1. メールアドレスに `taro@example.com` を入れて「コードを送る」。
2. 別のタブで **届いたメール**（http://localhost:8080/dev/mail）を開き、6 桁のコードを見て入れます。
3. 「はじめての方の登録」で、メインセンターの検索に「デモ」と入れて **デモ店** を選び、お名前（なんでも可）を入れ、同意にチェックして「登録する」。
4. メールアドレスがデモ店の記録と一致するので、そのまま **見本 太郎** さんの画面（ボール 3 個）になります。
5. 画面の「パスキーを作る」で、次回からはメールなしでサインインできます（パソコンの指紋・顔認証・PIN など）。

ほかのアドレス（例 `test@example.com`）で登録すると、デモ店に新しいお客様として記録が作られ、スタッフの画面のお客様一覧に出ます。
スタッフの画面でボールを足すと、お客様アプリの画面にも 1 分以内に出ます。

スタッフとお客様を同時に試すときは、別のタブ（または別のブラウザ）で開いてください。

## 4. スマホから開く（同じ Wi-Fi）

```
HOST=0.0.0.0 npm run testenv
```

（PowerShell は `$env:HOST="0.0.0.0"; npm run testenv`）で起動し、スマホのブラウザで `http://<パソコンの IP アドレス>:8080/?app=customer` を開きます。
IP アドレスは、Mac は「システム設定 → Wi-Fi → 詳細」、Windows は `ipconfig` の「IPv4 アドレス」で分かります。
初回は、パソコンのファイアウォールが接続を許可するか聞いてくることがあります。

- メールのコードでのサインイン・登録はスマホでも使えます。
- **パスキーはスマホからは作れません**。パスキーは https か localhost でしか動かないためです。パスキーをスマホで試すのは、https のステージング（docs/SERVICE.md §11）で行います。

## 5. データを消す・やり直す

データは `data/testenv` にたまります。サーバーを止めてから次を打つと消え、次の起動で最初のデモ店に戻ります。

```
npm run testenv:reset
```

## 6. うまくいかないとき

| 症状 | 対処 |
|---|---|
| `node: command not found`／`node は認識されていません` | Node.js を入れ、ターミナルを開き直す |
| `node:sqlite` のエラー、または `v20` などが出る | Node.js が古い。22.5 以上を入れる |
| `EADDRINUSE` | ポートが使用中。`PORT=9000` などで起動する |
| パスキーのボタンが出ない・失敗する | `127.0.0.1` ではなく `localhost` で開く |
| コードのメールが見当たらない | http://localhost:8080/dev/mail を再読み込み（新しい順） |

外からも開ける無料のテスト環境は docs/RENDER.md、本番のサーバーとして公開する手順は docs/SERVICE.md にあります。

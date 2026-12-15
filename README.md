# Slackをブラウザで開く

Slack のリンクをクリックすると、起動画面の「このリンクをブラウザで開く」を自動で選択する Chrome 拡張機能です。Slack が用意した宛先をそのまま使うので、メッセージやスレッドの情報を引き継げます。ワークスペースごとの設定は不要です。

## インストール

1. [最新版の ZIP をダウンロード](https://github.com/KareKyasu/slack-in-chrome/releases/latest/download/Slack-in-Chrome.zip)し、移動や削除をしない場所に展開します。
2. Chrome のアドレスバーに `chrome://extensions/` と入力し、右上の「デベロッパー モード」をオンにします。
3. 「パッケージ化されていない拡張機能を読み込む」から、`manifest.json` のあるフォルダを選択します。
4. Chrome で Slack にログインして、メールなどから Slack のメッセージリンクを開いてください。

更新するときは同じフォルダに新しいファイルを展開し、拡張機能の管理画面で再読み込みします。無効化と削除も同じ画面で行えます。

## 動作とプライバシー

- Slack の HTTPS リンクのうち `/archives/`、`/messages/`、`/ssb/redirect`、`/app_redirect` で始まるページだけで実行します。Web 版の `/client/` では動作しません。
- ページ読み込みの開始時に、キャンセル可能な Slack アプリへの遷移を止めます。起動画面にブラウザ版へのリンクが現れたら、宛先を確認して同じタブで開きます。
- 閲覧履歴や Cookie の読み取り権限は要求しません。アクセスログの保存、分析サービスへの送信、バックグラウンドでの通信はありません。
- ブラウザを通さずに OS から直接開く `slack://` リンクは対象外です。Slack 側の仕様変更やリンクの種類によっては、確認画面が残る場合があります。

## 開発

Manifest V3 を使っています。ビルドは不要で、リポジトリのルートを直接 Chrome に読み込めます。

テストでは一時プロファイルと模擬ページを使います。Slack アカウントは不要です。Node.js 22 以降で以下を実行してください。

```sh
npm install --no-save --no-package-lock playwright-core@1.66.0
npx playwright-core install chromium
node tests/browser.mjs
```

Slack 社による公式の拡張機能ではありません。

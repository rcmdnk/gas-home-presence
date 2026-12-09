# Home Presence for Google Apps Script

[English](README.md)

全員が外出中に最初の一人が帰宅したときや、最後の一人が外出したときに、スマートデバイスを自動で操作します。iPhoneのショートカットからGoogle Apps Scriptに帰宅・外出を通知し、設定したAlexaの定型アクションやSwitchBotのシーンを実行します。Google Sheetsにユーザーごとの履歴を残すこともできます。

## 1. Apps Scriptを設定する

1. [Apps Script](https://script.google.com/) でプロジェクトを作ります。リポジトリのJavaScriptファイルをスクリプトファイルとして、`Admin.html`、`Invite.html`、`PresenceQr.html` をHTMLファイルとして追加します。プロジェクトの設定でマニフェストの編集を有効にし、`appsscript.json` をコピーします。必要に応じてタイムゾーンを変更してください。コマンドラインから設定する場合は [claspのガイド](https://developers.google.com/apps-script/guides/clasp) を参照してください。
2. **デプロイ → 新しいデプロイ → ウェブアプリ**を選び、実行ユーザーを自分にします。iPhoneのショートカットからGoogleログインなしで使う場合は、アクセス権を「全員」にします。Webアプリの各操作は、用途に応じて管理者パスワード、招待コード、またはユーザートークンで認証します。
3. 発行された `/exec` で終わるURLを開き、**初期設定ツール**を展開します。決めておいた管理者パスワードを入力して **SHA-256を計算** を押します。新規セットアップ時は **ルートキーを生成** を押します。
4. Apps Scriptエディタの **プロジェクトの設定 → スクリプト プロパティ** で、生成した2つの値を下表の名前で保存します。値は文字列で入力します。Webアプリには元のパスワードでログインします。以後も同じURLを使うには、既存のデプロイを更新してください。

| プロパティ | 値の取得・設定方法 |
| --- | --- |
| `PRESENCE_ADMIN_PASSWORD_SHA256` | 必須。自分で長い管理者パスワードを決め、UTF-8のSHA-256を小文字16進数64桁にして保存します。管理画面に入力するのは元のパスワードです。 |
| `PRESENCE_ADMIN_ROOT_KEY` | 必須。暗号学的乱数32バイトを生成し、小文字16進数64桁で保存します。既存運用では、この値を変えると登録済みユーザーのトークンに影響します。 |
| `PRESENCE_HISTORY_SPREADSHEET_ID` | 任意。自分が書き込めるGoogle Sheetsを指定し、URLの `/d/` と次の `/` の間にあるIDを入れます。新しいシートを自動作成して連携する場合は、このプロパティを空欄にし、プロジェクトのオーナーとしてApps Scriptエディタで `setupPresenceHistory_` を実行します。作成したシートのIDが保存され、URLが実行ログに表示されます。未設定のままこの関数を実行しなければ、シートへの履歴記録は行われません。ユーザーごとにタブが作られます。 |
| `PRESENCE_OUTPUT_LANGUAGE` | 任意。新しい履歴と実行ログの言語を `en` または `ja` で指定します。管理画面からも変更できます。既定は `ja` です。 |

`PRESENCE_USER_…`、`PRESENCE_STATE_…`、`PRESENCE_INVITE_…` はアプリが生成します。

## 2. iPhoneを登録する

1. 管理画面からユーザーを追加し、招待QRコードを表示します。対象ユーザーのiPhoneで読み取り、招待画面に沿って帰宅用と外出用のURLを表示します。
2. **ショートカット → オートメーション** で、自宅を指定して **到着** を作成し、**すぐに実行** を選びます。**URLの内容を取得** を追加して帰宅用URLを貼り付けます。方法を **POST**、本文を **JSON** にし、`deviceKey` というテキストフィールドを追加して、招待画面の共通デバイスキーを値に貼り付けます。
3. **出発** も同様に作成し、外出用URLを設定します。境界付近で繰り返し作動するのを減らすため、外出の範囲は帰宅より広くします。
4. 両方を実行して、Webアプリがイベントを受け付けるか確認します。履歴を有効にした場合は、Google Sheetsのそのユーザーのタブを確認します。世帯全体の在宅状況が変わる場合は、テストでも設定済みのアクションが実行されます。

ユーザーを増やす場合も同じ管理画面から追加して、iPhoneごとに登録します。招待と発行されたURLには認証情報が含まれるため、対象ユーザーだけに共有してください。

## 3. Alexaの定型アクションを設定する

Alexaアプリで帰宅・外出用の定型アクションを用意します。この連携は非公式のAlexa APIを使い、日本のAmazonアカウント向けです。

| プロパティ | 値の取得・設定方法 |
| --- | --- |
| `ALEXA_REFRESH_TOKEN` | CLIで自分のAmazonアカウントにログインし、出力の `refreshToken` の値を使います。 |
| `ALEXA_HOME_ROUTINE` | Alexaアプリで作成した帰宅用の定型アクション名。例 `帰宅`。 |
| `ALEXA_AWAY_ROUTINE` | Alexaアプリで作成した外出用の定型アクション名。例 `外出`。 |
| `ALEXA_ECHO_NAME` | 定型アクションがEchoを必要とする場合に設定します。Alexaアプリのデバイス詳細に表示される名前を入力します。 |

#### Alexa のリフレッシュトークンを取得する

Git と対応する Node.js LTS（例として Node.js 24）が入ったパソコンで、PowerShell またはターミナルから以下を実行します。日本の Amazon アカウント用のログイン画面がローカルに立ち上がります。

```sh
git clone https://github.com/adn77/alexa-cookie-cli.git
cd alexa-cookie-cli
npm ci --omit=dev
node ./alexa-cookie-cli.js -p amazon.co.jp -b amazon.co.jp -a ja_JP -L ja-JP -B 127.0.0.1 -P 18080
```

1. ターミナルを開いたまま、同じパソコンのブラウザで CLI が表示した URL（通常は `http://127.0.0.1:18080/`）を開きます。
2. Alexa の定型アクションを作成した Amazon.co.jp のアカウントでログインし、追加認証が表示されたら完了します。
3. ターミナルに表示された `refreshToken:` の後ろの値をコピーし、Apps Script の **プロジェクトの設定 → スクリプト プロパティ** で `ALEXA_REFRESH_TOKEN` に設定します。トークンは他人と共有しないでください。
4. Alexa アプリに表示されるとおりに定型アクション名を設定し、Apps Script エディタで `alexaCheckRoutines` を実行して、実行ログに定型アクション名が表示されることを確認します。

Windows の実行ファイルで V8 バイトコードのエラーが出る場合は、上記の Node.js での起動方法を使います。ローカルページを開けない場合は、CLI が動いているかを確認し、CLI が表示したポートで開きます。ログイン後にトークンが出ない場合は、[日本の Amazon アカウントでの事例](https://zenn.dev/ai_daigakusei/articles/alexa-speak-from-pc-japan)を参照してください。

定型アクション名を空欄にすると、そのイベントではAlexaを呼び出しません。

まずエディタで `alexaCheckRoutines` を実行すると、家電を動かさずに接続と定型アクション名を確認できます。`alexaTestHome` と `alexaTestAway` は実機を操作します。

## 4. SwitchBotシーンを設定する（任意）

SwitchBotアプリの **プロフィール → 設定 → 開発者向けオプション**からトークンとシークレットを取得します。開発者向けオプションの表示方法は[SwitchBot公式APIドキュメント](https://github.com/OpenWonderLabs/SwitchBotAPI)を参照してください。

| プロパティ | 値の取得・設定方法 |
| --- | --- |
| `SWITCHBOT_ENABLED` | 併用する場合は `true`。使わない場合は `false` または未設定。 |
| `SWITCHBOT_TOKEN` / `SWITCHBOT_SECRET` | SwitchBotアプリで取得した認証情報。 |
| `SWITCHBOT_FIRST_HOME_SCENE_NAME` | SwitchBotアプリで作成した帰宅用シーン名。 |
| `SWITCHBOT_ALL_AWAY_SCENE_NAME` | SwitchBotアプリで作成した外出用シーン名。 |

シーン名を空欄にすると、そのイベントではSwitchBotを呼び出しません。

`checkSwitchBotPresenceScenes` で、実行せずに登録名と照合できます。

## 言語設定

管理画面と招待画面の既定は英語です。画面上部で日本語に切り替えられます。今後の履歴と実行ログの言語は、管理画面の「ログと履歴の言語」またはスクリプトプロパティ `PRESENCE_OUTPUT_LANGUAGE`（`ja` または `en`）で設定します。未設定時は日本語です。

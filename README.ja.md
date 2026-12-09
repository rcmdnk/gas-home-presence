# Home Presence for Google Apps Script

[English](README.md)

iPhoneのショートカットから帰宅・外出を記録するGoogle Apps ScriptのWebアプリです。最後の一人が外出したときと、全員外出中に最初の一人が帰宅したときに、設定したAlexaの定型アクションを実行します。Google Sheetsへの履歴記録とSwitchBotシーンの併用にも対応します。

## 1. Apps Scriptを設定する

1. [Apps Script](https://script.google.com/) でプロジェクトを作ります。リポジトリのJavaScriptファイルをスクリプトファイルとして、`Admin.html` と `Invite.html` をHTMLファイルとして追加します。プロジェクトの設定でマニフェストの編集を有効にし、`appsscript.json` をコピーします。必要に応じてタイムゾーンを変更してください。コマンドラインから設定する場合は [claspのガイド](https://developers.google.com/apps-script/guides/clasp) を参照してください。
2. **プロジェクトの設定 → スクリプト プロパティ**に、以下の必須プロパティ2つを入れます。値は文字列です。
3. **デプロイ → 新しいデプロイ → ウェブアプリ**を選び、実行ユーザーを自分にします。iPhoneのショートカットからGoogleログインなしで使う場合は、アクセス権を「全員」にします。Webアプリの各操作は、用途に応じて管理者パスワード、招待コード、またはユーザートークンで認証します。
4. 発行された `/exec` で終わるURLをコピーします。そのURLを開き、元の管理者パスワードでログインします。以後は既存デプロイを新しいバージョンに更新すると、同じURLを使えます。

| プロパティ | 値の取得・設定方法 |
| --- | --- |
| `PRESENCE_ADMIN_PASSWORD_SHA256` | 必須。自分で長い管理者パスワードを決め、UTF-8のSHA-256を小文字16進数64桁にして保存します。管理画面に入力するのは元のパスワードです。 |
| `PRESENCE_ADMIN_ROOT_KEY` | 必須。暗号学的乱数32バイトを生成し、小文字16進数64桁で保存します。既存運用では、この値を変えると登録済みユーザーのトークンに影響します。 |
| `PRESENCE_HISTORY_SPREADSHEET_ID` | 任意。自分が書き込めるGoogle Sheetsを指定し、URLの `/d/` と次の `/` の間にあるIDを入れます。帰宅と外出の履歴はユーザーごとのタブに記録します。 |
| `PRESENCE_SHORTCUT_LINK` | 任意。共有用ショートカットのiCloudリンクがある場合のみ、管理画面またはスクリプトプロパティで設定します。QRコードから開く画面には、2つのシンプルなオートメーションで設定する手順もあります。 |
| `PRESENCE_OUTPUT_LANGUAGE` | 任意。新しい履歴と実行ログの言語を `en` または `ja` で指定します。管理画面からも変更できます。既定は `ja` です。 |

Node.jsでルートキーを生成する例です。実行結果はスクリプトプロパティに直接入力します。

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

PowerShell 7でパスワードを入力し、SHA-256を計算する例です。

```powershell
$adminSecret = Read-Host 'Admin password' -AsSecureString
$adminPlain = [System.Net.NetworkCredential]::new('', $adminSecret).Password
$adminBytes = [System.Text.Encoding]::UTF8.GetBytes($adminPlain)
[Convert]::ToHexString([System.Security.Cryptography.SHA256]::HashData($adminBytes)).ToLowerInvariant()
Remove-Variable adminSecret, adminPlain, adminBytes
```

`PRESENCE_USER_…`、`PRESENCE_STATE_…`、`PRESENCE_INVITE_…` はアプリが生成します。`PRESENCE_TOKEN_…` は旧方式との互換用です。

## 2. iPhoneを登録する

1. 管理画面からユーザーを追加し、招待QRコードを表示します。対象ユーザーのiPhoneで読み取り、招待画面に沿って帰宅用と外出用のURLを表示します。
2. **ショートカット → オートメーション** で、自宅を指定して **到着** を作成し、**すぐに実行** を選びます。**URLの内容を取得** を追加して帰宅用URLを貼り付けます。方法を **POST**、本文を **JSON** にし、`deviceKey` というテキストフィールドを追加して、招待画面の共通デバイスキーを値に貼り付けます。
3. **出発** も同様に作成し、外出用URLを設定します。境界付近で繰り返し作動するのを減らすため、外出の範囲は帰宅より広くします。
4. 両方を実行して、Webアプリがイベントを受け付けるか確認します。履歴を有効にした場合は、Google Sheetsのそのユーザーのタブを確認します。世帯全体の在宅状況が変わる場合は、テストでも設定済みのアクションが実行されます。

ユーザーを増やす場合も同じ管理画面から追加して、iPhoneごとに登録します。招待と発行されたURLには認証情報が含まれるため、対象ユーザーだけに共有してください。

## 3. Alexaの定型アクションを設定する

Alexaアプリで帰宅・外出用の定型アクションを用意します。この連携は非公式のAlexa APIを使い、日本のAmazonアカウント向けです。Windows版実行ファイルが起動しない場合は、[alexa-cookie-cli](https://github.com/adn77/alexa-cookie-cli) のソースをNode.jsで起動できます。日本向けログインが認証完了後に止まる場合は、[日本アカウント向けの事例](https://zenn.dev/ai_daigakusei/articles/alexa-speak-from-pc-japan)を参照してください。Amazonのログイン仕様が変わると、再認証や対応が必要になる場合があります。

| プロパティ | 値の取得・設定方法 |
| --- | --- |
| `ALEXA_REFRESH_TOKEN` | CLIで自分のAmazonアカウントにログインし、出力の `refreshToken` の値を使います。 |
| `ALEXA_HOME_ROUTINE` | Alexaアプリで作成した帰宅用の定型アクション名。例 `帰宅`。 |
| `ALEXA_AWAY_ROUTINE` | Alexaアプリで作成した外出用の定型アクション名。例 `外出`。 |
| `ALEXA_ECHO_NAME` | 定型アクションがEchoを必要とする場合に設定します。Alexaアプリのデバイス詳細に表示される名前を入力します。 |

まずエディタで `alexaCheckRoutines` を実行すると、家電を動かさずに接続と定型アクション名を確認できます。`alexaTestHome` と `alexaTestAway` は実機を操作します。

## 4. SwitchBotシーンを設定する（任意）

SwitchBotアプリの **プロフィール → 設定 → 開発者向けオプション**からトークンとシークレットを取得します。開発者向けオプションの表示方法は[SwitchBot公式APIドキュメント](https://github.com/OpenWonderLabs/SwitchBotAPI)を参照してください。

| プロパティ | 値の取得・設定方法 |
| --- | --- |
| `SWITCHBOT_ENABLED` | 併用する場合は `true`。使わない場合は `false` または未設定。 |
| `SWITCHBOT_TOKEN` / `SWITCHBOT_SECRET` | SwitchBotアプリで取得した認証情報。 |
| `SWITCHBOT_FIRST_HOME_SCENE_NAME` | SwitchBotアプリで作成した帰宅用シーン名。 |
| `SWITCHBOT_ALL_AWAY_SCENE_NAME` | SwitchBotアプリで作成した外出用シーン名。 |
| `SWITCHBOT_FIRST_HOME_SCENE_ID` / `SWITCHBOT_ALL_AWAY_SCENE_ID` | 旧設定との互換用。対応するシーン名が未設定の場合に利用します。 |

`checkSwitchBotPresenceScenes` で、実行せずに登録名と照合できます。

## 言語設定

管理画面と招待画面の既定は英語です。画面上部で日本語に切り替えられます。今後の履歴と実行ログの言語は、管理画面の「ログと履歴の言語」またはスクリプトプロパティ `PRESENCE_OUTPUT_LANGUAGE`（`ja` または `en`）で設定します。未設定時は日本語です。

## 公開リポジトリに含めるもの

ソース、公開向けREADME、個人設定が入っていない `appsscript.json` を管理します。各自の `.clasp.json`、`.clasprc.json`、OAuthクライアント情報、スクリプトプロパティのエクスポート、稼働中のWebアプリURL、履歴シートID、招待リンク、ログ、実ユーザー情報はコミット対象から外します。公開前に初回コミットと以降の履歴に実値が混ざっていないことを確認します。

リポジトリの公開と、稼働中のApps Scriptプロジェクトの共有権限は別々に管理します。

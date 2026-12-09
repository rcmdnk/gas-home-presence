# Home Presence for Google Apps Script

iPhoneのショートカットから帰宅・外出を記録するGoogle Apps ScriptのWebアプリです。最後の一人が外出したときと、全員外出中に最初の一人が帰宅したときに、設定したAlexaの定型アクションを実行します。Google Sheetsへの履歴記録とSwitchBotシーンの併用にも対応します。

## Apps Scriptのセットアップ

1. [Apps Script](https://script.google.com/) で自分のプロジェクトを作り、ソースを追加します。HTMLファイル名は `Admin.html` と `Invite.html` にします。既存プロジェクトを管理する場合は、[claspのガイド](https://developers.google.com/apps-script/guides/clasp)に沿ってログインし、スクリプトIDで取得します。
2. **プロジェクトの設定 → スクリプト プロパティ**に、このページに記載した設定を入れます。値は文字列です。
3. **デプロイ → 新しいデプロイ → ウェブアプリ**を選び、実行ユーザーを自分にします。iPhoneのショートカットからGoogleログインなしで使う場合は、アクセス権を「全員」にします。Webアプリの各操作は、用途に応じて管理者パスワード、招待コード、またはユーザートークンで認証します。
4. 発行された `/exec` のURLを開き、管理者パスワードでログインします。ユーザーを追加し、招待QRから、そのユーザーのiPhoneに帰宅・外出のオートメーションを設定します。
5. 更新時は既存デプロイを新しいバージョンに更新すると、ショートカットのURLを引き継げます。

## 基本設定

| プロパティ | 値の取得・設定方法 |
| --- | --- |
| `PRESENCE_ADMIN_PASSWORD_SHA256` | 自分で長い管理者パスワードを決め、UTF-8のSHA-256を小文字16進数64桁にして保存します。管理画面に入力するのは元のパスワードです。 |
| `PRESENCE_ADMIN_ROOT_KEY` | 暗号学的乱数32バイトを生成し、小文字16進数64桁で保存します。既存運用では、この値を変えると登録済みユーザーのトークンに影響します。 |
| `PRESENCE_HISTORY_SPREADSHEET_ID` | 任意。自分が書き込めるGoogle Sheetsを指定し、URLの `/d/` と次の `/` の間にあるIDを入れます。 |
| `PRESENCE_SHORTCUT_LINK` | 任意。共有用ショートカットのiCloudリンクがある場合のみ、管理画面またはスクリプトプロパティで設定します。 |

Node.jsでルートキーを生成する例です。実行結果はスクリプトプロパティに直接入力します。

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

PowerShellでパスワードを入力し、SHA-256を計算する例です。

```powershell
$adminSecret = Read-Host '管理者パスワード' -AsSecureString
$adminPlain = [System.Net.NetworkCredential]::new('', $adminSecret).Password
$adminBytes = [System.Text.Encoding]::UTF8.GetBytes($adminPlain)
[Convert]::ToHexString([System.Security.Cryptography.SHA256]::HashData($adminBytes)).ToLowerInvariant()
Remove-Variable adminSecret, adminPlain, adminBytes
```

`PRESENCE_USER_…`、`PRESENCE_STATE_…`、`PRESENCE_INVITE_…` はアプリが生成します。`PRESENCE_TOKEN_…` は旧方式との互換用です。

## Alexa連携

Alexaアプリで帰宅・外出用の定型アクションを用意します。この連携は非公式のAlexa APIを使い、日本のAmazonアカウント向けです。Windows版実行ファイルが起動しない場合は、[alexa-cookie-cli](https://github.com/adn77/alexa-cookie-cli) のソースをNode.jsで起動できます。日本向けログインが認証完了後に止まる場合は、[日本アカウント向けの事例](https://zenn.dev/ai_daigakusei/articles/alexa-speak-from-pc-japan)を参照してください。Amazonのログイン仕様が変わると、再認証や対応が必要になる場合があります。

| プロパティ | 値の取得・設定方法 |
| --- | --- |
| `ALEXA_REFRESH_TOKEN` | CLIで自分のAmazonアカウントにログインし、出力の `refreshToken` の値を使います。 |
| `ALEXA_HOME_ROUTINE` | Alexaアプリで作成した帰宅用の定型アクション名。例 `帰宅`。 |
| `ALEXA_AWAY_ROUTINE` | Alexaアプリで作成した外出用の定型アクション名。例 `外出`。 |
| `ALEXA_ECHO_NAME` | 定型アクションがEchoを必要とする場合に設定します。Alexaアプリのデバイス詳細に表示される名前を入力します。 |

まずエディタで `alexaCheckRoutines` を実行すると、家電を動かさずに接続と定型アクション名を確認できます。`alexaTestHome` と `alexaTestAway` は実機を操作します。

## SwitchBot連携（任意）

SwitchBotアプリの **プロフィール → 設定 → 開発者向けオプション**からトークンとシークレットを取得します。開発者向けオプションの表示方法は[SwitchBot公式APIドキュメント](https://github.com/OpenWonderLabs/SwitchBotAPI)を参照してください。

| プロパティ | 値の取得・設定方法 |
| --- | --- |
| `SWITCHBOT_ENABLED` | 併用する場合は `true`。使わない場合は `false` または未設定。 |
| `SWITCHBOT_TOKEN` / `SWITCHBOT_SECRET` | SwitchBotアプリで取得した認証情報。 |
| `SWITCHBOT_FIRST_HOME_SCENE_NAME` | SwitchBotアプリで作成した帰宅用シーン名。 |
| `SWITCHBOT_ALL_AWAY_SCENE_NAME` | SwitchBotアプリで作成した外出用シーン名。 |
| `SWITCHBOT_FIRST_HOME_SCENE_ID` / `SWITCHBOT_ALL_AWAY_SCENE_ID` | 旧設定との互換用。対応するシーン名が未設定の場合に利用します。 |

`checkSwitchBotPresenceScenes` で、実行せずに登録名と照合できます。

## 公開リポジトリに含めるもの

ソース、公開向けREADME、個人設定が入っていない `appsscript.json` を管理します。各自の `.clasp.json`、`.clasprc.json`、OAuthクライアント情報、スクリプトプロパティのエクスポート、稼働中のWebアプリURL、履歴シートID、招待リンク、ログ、実ユーザー情報はコミット対象から外します。公開前に初回コミットと以降の履歴に実値が混ざっていないことを確認します。

リポジトリの公開と、稼働中のApps Scriptプロジェクトの共有権限は別々に管理します。

## 言語設定

管理画面と招待画面の既定は英語です。画面上部で日本語に切り替えられます。今後の履歴と実行ログの言語は、管理画面の「ログと履歴の言語」またはスクリプトプロパティ `PRESENCE_OUTPUT_LANGUAGE`（`ja` または `en`）で設定します。未設定時は日本語です。

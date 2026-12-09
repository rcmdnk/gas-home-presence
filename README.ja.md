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
| `ALEXA_REFRESH_TOKEN` | [Alexa の取得・診断手順](https://github.com/rcmdnk/gas-alexa-check/blob/main/README.ja.md) |
| `ALEXA_HOME_ROUTINE` | Alexaアプリで作成した帰宅用の定型アクション名。例 `帰宅`。 |
| `ALEXA_AWAY_ROUTINE` | Alexaアプリで作成した外出用の定型アクション名。例 `外出`。 |
| `ALEXA_ECHO_NAME` | 定型アクションがEchoを必要とする場合に設定します。Alexaアプリのデバイス詳細に表示される名前を入力します。 |

定型アクション名を空欄にすると、そのイベントではAlexaを呼び出しません。

まずエディタで `alexaCheckRoutines` を実行すると、家電を動かさずに接続と定型アクション名を確認できます。`alexaTestHome` と `alexaTestAway` は実機を操作します。

## 4. SwitchBotシーンを設定する（任意）

| プロパティ | 値の取得・設定方法 |
| --- | --- |
| `SWITCHBOT_ENABLED` | 併用する場合は `true`。使わない場合は `false` または未設定。 |
| `SWITCHBOT_TOKEN` / `SWITCHBOT_SECRET` | [SwitchBot の取得・診断手順](https://github.com/rcmdnk/gas-switchbot-check/blob/main/README.ja.md) |
| `SWITCHBOT_FIRST_HOME_SCENE_NAME` | SwitchBotアプリで作成した帰宅用シーン名。 |
| `SWITCHBOT_ALL_AWAY_SCENE_NAME` | SwitchBotアプリで作成した外出用シーン名。 |

シーン名を空欄にすると、そのイベントではSwitchBotを呼び出しません。

`checkSwitchBotPresenceScenes` で、実行せずに登録名と照合できます。

## 言語設定

管理画面と招待画面の既定は英語です。画面上部で日本語に切り替えられます。今後の履歴と実行ログの言語は、管理画面の「ログと履歴の言語」またはスクリプトプロパティ `PRESENCE_OUTPUT_LANGUAGE`（`ja` または `en`）で設定します。未設定時は日本語です。

## 日別の在宅時間

1. 履歴記録を設定し、Apps Script エディタで `installDailyPresenceReport` を実行します。実行ログに **Daily Presence** タブのリンクが表示されます。集計は１時間ごとに更新されます。すぐに更新するには `refreshDailyPresenceReport` を実行します。
2. [Data Studio](https://datastudio.google.com/) で Google スプレッドシートをデータソースとして追加し、**Daily Presence** タブを選びます。１行目をヘッダーとして使い、**Date** を日付、**User** をテキスト、**Hours Home** を数値にします。
3. 期間設定とユーザー選択のプルダウンを追加します。日別の棒グラフは日付ディメンションを **Date**、指標を **Hours Home** にします。複数人を比較する場合は内訳に **User** を指定します。既定の期間は直近30日にします。
4. スコアカードには、合計に **SUM(Hours Home)**、人ごとの１日平均に **AVG(Hours Home)** を使います。個人の合計を確認するときは、その人を選択します。

集計は履歴シートのタイムゾーンを使い、日をまたぐ在宅時間は午前０時で分けます。記録開始後の在宅０時間の日も含みます。当日の値は最新の集計時点までです。

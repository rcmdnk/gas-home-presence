# Home Presence for Google Apps Script

[日本語版](README.ja.md)

Automatically control smart home devices when the first person comes home or the last person leaves. iPhone Shortcuts send arrival and departure events to Google Apps Script, which runs the configured Alexa routines or SwitchBot scenes. You can also keep a per-person history in Google Sheets.

## 1. Set up Apps Script

1. Create a project in [Google Apps Script](https://script.google.com/). Add the repository's JavaScript files as script files and add `Admin.html`, `Invite.html`, and `PresenceQr.html` as HTML files. Enable manifest editing in Project Settings and copy `appsscript.json`. Adjust its time zone if needed. For command-line setup, see the [clasp guide](https://developers.google.com/apps-script/guides/clasp).
2. Choose **Deploy → New deployment → Web app**. Set **Execute as** to yourself and **Who has access** to **Anyone** so Shortcuts can send events without a Google login. The app authenticates admin, enrollment, and event requests with the admin password, invitation credentials, and user credentials respectively.
3. Open the deployed URL ending in `/exec` and expand **Initial setup tools**. Enter your chosen admin password and select **Calculate SHA-256**. Select **Generate root key** for a new installation.
4. In the Apps Script editor, open **Project Settings → Script properties** and save the two generated values using the names below. Enter values as strings. Sign in to the web app with the original password. To keep the same URL for later releases, update the existing deployment.

| Script property | Value |
| --- | --- |
| `PRESENCE_ADMIN_PASSWORD_SHA256` | Required. Choose a long admin password and store the SHA-256 digest of its UTF-8 bytes as 64 lowercase hexadecimal characters. |
| `PRESENCE_ADMIN_ROOT_KEY` | Required. Generate 32 cryptographically random bytes and store them as 64 lowercase hexadecimal characters. Keep this key stable after users enroll, since changing it affects existing user credentials. |
| `PRESENCE_HISTORY_SPREADSHEET_ID` | Optional. Use a Google spreadsheet you can edit. Copy the ID between `/d/` and the next slash in its URL. To create and link a new spreadsheet automatically, leave this unset and run `setupPresenceHistory_` in the Apps Script editor as the project owner. It saves the new ID and logs the spreadsheet URL. If you leave it unset and skip this function, no spreadsheet history is recorded. Each user has a separate tab. |
| `PRESENCE_OUTPUT_LANGUAGE` | Optional. Set `en` or `ja` for new history entries and application logs. You can also change it in the admin page. The default is `ja`. |

The app manages `PRESENCE_USER_…`, `PRESENCE_STATE_…`, and `PRESENCE_INVITE_…`.

## 2. Enroll an iPhone

1. Add a user in the admin page and display their invitation QR code. Scan it on that user's iPhone and follow the enrollment page to reveal the arrival and departure URLs.
2. In **Shortcuts → Automation**, create an **Arrive** automation for home and select **Run Immediately**. Add **Get Contents of URL** and paste the arrival URL. Set the method to **POST** and the request body to **JSON**. Add a text field named `deviceKey` and paste the shared device key from the invitation page as its value.
3. Repeat with a **Leave** automation and the departure URL. Use a larger radius for Leave than for Arrive to reduce repeated triggers near the boundary.
4. Run each automation to check that the web app accepts the events. If history is enabled, look for the entries on that user's tab in Google Sheets. A test can run configured household actions when it changes the household state.

Add more users from the same admin page and repeat enrollment for each iPhone. Keep invitations and the generated event URLs private because they contain credentials.

## 3. Configure Alexa routines

Create home and away routines in the Alexa app. This integration uses an unofficial Alexa API configured for Japanese Amazon accounts.

| Script property | Value |
| --- | --- |
| `ALEXA_REFRESH_TOKEN` | The CLI's `refreshToken` value. |
| `ALEXA_HOME_ROUTINE` | The exact name of the routine to run when the first person comes home. |
| `ALEXA_AWAY_ROUTINE` | The exact name of the routine to run when the last person leaves. |
| `ALEXA_ECHO_NAME` | Set the Echo device name from the Alexa app if a routine requires an explicit Echo. |

#### Get the Alexa refresh token

On a computer with Git and a supported Node.js LTS release (for example, Node.js 24), run these commands in PowerShell or a terminal. The CLI starts a local Amazon sign-in proxy for a Japanese account.

```sh
git clone https://github.com/adn77/alexa-cookie-cli.git
cd alexa-cookie-cli
npm ci --omit=dev
node ./alexa-cookie-cli.js -p amazon.co.jp -b amazon.co.jp -a ja_JP -L ja-JP -B 127.0.0.1 -P 18080
```

1. Keep the terminal open. In a browser on the same computer, open the address printed by the CLI, normally `http://127.0.0.1:18080/`.
2. Sign in with the Amazon Japan account that owns the Alexa routines and complete any verification prompts.
3. Copy the value after `refreshToken:` in the terminal output. Paste that value into the Apps Script **Project Settings → Script properties** entry named `ALEXA_REFRESH_TOKEN`. Keep the token private.
4. Set the routine names exactly as shown in the Alexa app. Run `alexaCheckRoutines` from the Apps Script editor and check the execution log for the routine names.

If the Windows executable fails with a V8 bytecode error, use the Node.js commands above. If the local page does not open, verify that the CLI is still running and use the port it printed. If sign-in finishes but the CLI prints no token, see the [Amazon Japan sign-in example](https://zenn.dev/ai_daigakusei/articles/alexa-speak-from-pc-japan).

Leave a routine name blank to skip Alexa for that event.

Run `alexaCheckRoutines` in the Apps Script editor to verify the connection and routine names. `alexaTestHome` and `alexaTestAway` actually run the routines and may operate devices.

## 4. Configure SwitchBot scenes (optional)

Get a token and secret from **Profile → Settings → Developer Options** in the SwitchBot app. See the [SwitchBot API documentation](https://github.com/OpenWonderLabs/SwitchBotAPI) for how to reveal Developer Options.

| Script property | Value |
| --- | --- |
| `SWITCHBOT_ENABLED` | Set to `true` to enable. Leave unset or use `false` to disable. |
| `SWITCHBOT_TOKEN` / `SWITCHBOT_SECRET` | Credentials from the SwitchBot app. |
| `SWITCHBOT_FIRST_HOME_SCENE_NAME` | The exact name of the scene for the first arrival. |
| `SWITCHBOT_ALL_AWAY_SCENE_NAME` | The exact name of the scene for the last departure. |

Leave the scene name blank to skip SwitchBot for that event.

Run `checkSwitchBotPresenceScenes` in the Apps Script editor to check the names without running the scenes.

## Language

The admin and invitation pages open in English by default. Use the language selector at the top of each page to switch to Japanese. Set the language for future history entries and application logs separately using **Log and history language** in the admin page or `PRESENCE_OUTPUT_LANGUAGE`.

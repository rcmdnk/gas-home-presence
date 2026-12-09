# Home Presence for Google Apps Script

[日本語版](README.ja.md)

Record arrivals and departures from iPhone Shortcuts. A household action runs when the last person leaves or the first person returns to an empty home. The app supports per-person history in Google Sheets, Alexa routines, and optional SwitchBot scenes.

## 1. Set up Apps Script

1. Create a project in [Google Apps Script](https://script.google.com/). Add the repository's JavaScript files as script files and add `Admin.html` and `Invite.html` as HTML files. Enable manifest editing in Project Settings and copy `appsscript.json`. Adjust its time zone if needed. For command-line setup, see the [clasp guide](https://developers.google.com/apps-script/guides/clasp).
2. Open **Project Settings → Script properties** and add the two required properties below. Enter all property values as strings.
3. Choose **Deploy → New deployment → Web app**. Set **Execute as** to yourself and **Who has access** to **Anyone** so Shortcuts can send events without a Google login. The app authenticates admin, enrollment, and event requests with the admin password, invitation credentials, and user credentials respectively.
4. Copy the deployed URL ending in `/exec`. Open it and sign in with the original admin password. For later releases, update the existing deployment to a new version to keep the same URL.

| Script property | Value |
| --- | --- |
| `PRESENCE_ADMIN_PASSWORD_SHA256` | Required. Choose a long admin password and store the SHA-256 digest of its UTF-8 bytes as 64 lowercase hexadecimal characters. |
| `PRESENCE_ADMIN_ROOT_KEY` | Required. Generate 32 cryptographically random bytes and store them as 64 lowercase hexadecimal characters. Keep this key stable after users enroll, since changing it affects existing user credentials. |
| `PRESENCE_HISTORY_SPREADSHEET_ID` | Optional. Use a Google spreadsheet you can edit. Copy the ID between `/d/` and the next slash in its URL. The app records arrivals and departures on a separate tab for each user. |
| `PRESENCE_SHORTCUT_LINK` | Optional. Set an iCloud link in the admin page or Script properties if you provide a compatible shared Shortcut template. The QR page also offers a setup path that uses two simple automations. |
| `PRESENCE_OUTPUT_LANGUAGE` | Optional. Set `en` or `ja` for new history entries and application logs. You can also change it in the admin page. The default is `ja`. |

Generate the root key with Node.js.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Hash the admin password in PowerShell 7.

```powershell
$adminSecret = Read-Host 'Admin password' -AsSecureString
$adminPlain = [System.Net.NetworkCredential]::new('', $adminSecret).Password
$adminBytes = [System.Text.Encoding]::UTF8.GetBytes($adminPlain)
[Convert]::ToHexString([System.Security.Cryptography.SHA256]::HashData($adminBytes)).ToLowerInvariant()
Remove-Variable adminSecret, adminPlain, adminBytes
```

Enter the outputs directly in Script properties. The app manages `PRESENCE_USER_…`, `PRESENCE_STATE_…`, and `PRESENCE_INVITE_…`. `PRESENCE_TOKEN_…` is for legacy compatibility.

## 2. Enroll an iPhone

1. Add a user in the admin page and display their invitation QR code. Scan it on that user's iPhone and follow the enrollment page to reveal the arrival and departure URLs.
2. In **Shortcuts → Automation**, create an **Arrive** automation for home and select **Run Immediately**. Add **Get Contents of URL** and paste the arrival URL. Set the method to **POST** and the request body to **JSON**. Add a text field named `deviceKey` and paste the shared device key from the invitation page as its value.
3. Repeat with a **Leave** automation and the departure URL. Use a larger radius for Leave than for Arrive to reduce repeated triggers near the boundary.
4. Run each automation to check that the web app accepts the events. If history is enabled, look for the entries on that user's tab in Google Sheets. A test can run configured household actions when it changes the household state.

Add more users from the same admin page and repeat enrollment for each iPhone. Keep invitations and the generated event URLs private because they contain credentials.

## 3. Configure Alexa routines

Create home and away routines in the Alexa app. This integration uses an unofficial Alexa API configured for Japanese Amazon accounts. Use [alexa-cookie-cli](https://github.com/adn77/alexa-cookie-cli) to sign in to your own Amazon account and obtain the `refreshToken` from its output. If the Windows executable fails, run the CLI source with Node.js. If the Japan login stalls after authorization, see the [Japanese-account login example](https://zenn.dev/ai_daigakusei/articles/alexa-speak-from-pc-japan). Amazon login changes may require reauthentication or code updates.

| Script property | Value |
| --- | --- |
| `ALEXA_REFRESH_TOKEN` | The CLI's `refreshToken` value. |
| `ALEXA_HOME_ROUTINE` | The exact name of the routine to run when the first person comes home. |
| `ALEXA_AWAY_ROUTINE` | The exact name of the routine to run when the last person leaves. |
| `ALEXA_ECHO_NAME` | Set the Echo device name from the Alexa app if a routine requires an explicit Echo. |

Run `alexaCheckRoutines` in the Apps Script editor to verify the connection and routine names. `alexaTestHome` and `alexaTestAway` actually run the routines and may operate devices.

## 4. Configure SwitchBot scenes (optional)

Get a token and secret from **Profile → Settings → Developer Options** in the SwitchBot app. See the [SwitchBot API documentation](https://github.com/OpenWonderLabs/SwitchBotAPI) for how to reveal Developer Options.

| Script property | Value |
| --- | --- |
| `SWITCHBOT_ENABLED` | Set to `true` to enable. Leave unset or use `false` to disable. |
| `SWITCHBOT_TOKEN` / `SWITCHBOT_SECRET` | Credentials from the SwitchBot app. |
| `SWITCHBOT_FIRST_HOME_SCENE_NAME` | The exact name of the scene for the first arrival. |
| `SWITCHBOT_ALL_AWAY_SCENE_NAME` | The exact name of the scene for the last departure. |
| `SWITCHBOT_FIRST_HOME_SCENE_ID` / `SWITCHBOT_ALL_AWAY_SCENE_ID` | Legacy scene IDs. Each is used when its corresponding scene name is unset. |

Run `checkSwitchBotPresenceScenes` in the Apps Script editor to check the names without running the scenes.

## Language

The admin and invitation pages open in English by default. Use the language selector at the top of each page to switch to Japanese. Set the language for future history entries and application logs separately using **Log and history language** in the admin page or `PRESENCE_OUTPUT_LANGUAGE`.

## Publishing the source

Track the source, the READMEs, and a generic `appsscript.json`. Keep local `.clasp.json` and `.clasprc.json` files, OAuth credentials, Script properties exports, live deployment URLs, spreadsheet IDs, invitation URLs, logs, and household data out of Git. Check the full Git history for real values before publishing. Manage the permissions of the GitHub repository and the deployed Apps Script project independently.

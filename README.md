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
| `ALEXA_REFRESH_TOKEN` | [Alexa credential setup and diagnostics](https://github.com/rcmdnk/gas-alexa-check/blob/main/README.md) |
| `ALEXA_HOME_ROUTINE` | The exact name of the routine to run when the first person comes home. |
| `ALEXA_AWAY_ROUTINE` | The exact name of the routine to run when the last person leaves. |
| `ALEXA_ECHO_NAME` | Set the Echo device name from the Alexa app if a routine requires an explicit Echo. |

Leave a routine name blank to skip Alexa for that event.

Run `alexaCheckRoutines` in the Apps Script editor to verify the connection and routine names. `alexaTestHome` and `alexaTestAway` actually run the routines and may operate devices.

## 4. Configure SwitchBot scenes (optional)

| Script property | Value |
| --- | --- |
| `SWITCHBOT_ENABLED` | Set to `true` to enable. Leave unset or use `false` to disable. |
| `SWITCHBOT_TOKEN` / `SWITCHBOT_SECRET` | [SwitchBot credential setup and diagnostics](https://github.com/rcmdnk/gas-switchbot-check/blob/main/README.md) |
| `SWITCHBOT_FIRST_HOME_SCENE_NAME` | The exact name of the scene for the first arrival. |
| `SWITCHBOT_ALL_AWAY_SCENE_NAME` | The exact name of the scene for the last departure. |

Leave the scene name blank to skip SwitchBot for that event.

Run `checkSwitchBotPresenceScenes` in the Apps Script editor to check the names without running the scenes.

## Language

The admin and invitation pages open in English by default. Use the language selector at the top of each page to switch to Japanese. Set the language for future history entries and application logs separately using **Log and history language** in the admin page or `PRESENCE_OUTPUT_LANGUAGE`.

## Daily time at home

1. Set up history recording and run `installDailyPresenceReport` in the Apps Script editor. The execution log links to the **Daily Presence** tab. The script refreshes it hourly. Run `refreshDailyPresenceReport` to refresh it on demand.
2. In [Data Studio](https://datastudio.google.com/), add a Google Sheets data source and select the **Daily Presence** tab. Keep the first row as headers. Set **Date** to Date, **User** to Text and **Hours Home** to Number.
3. Add a date range control and a user dropdown. Use **Date** for the chart's date dimension and **Hours Home** as the metric. Use a daily bar chart, with **User** as a breakdown when comparing people. Set the default period to the last 30 days.
4. For scorecards, use **SUM(Hours Home)** for total hours and **AVG(Hours Home)** for the daily average per person. Select one person when viewing an individual's total.

The report uses the history spreadsheet's time zone and splits overnight stays at midnight. It includes days with zero hours after recording begins. Today's value covers the time through the latest refresh.

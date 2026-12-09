# Home Presence for Google Apps Script

[日本語のセットアップ手順](README.ja.md)

A Google Apps Script web app that records arrivals and departures reported by iPhone Shortcuts. It supports household presence, history in Google Sheets, Alexa routines, and optional SwitchBot scenes.

## Setup

See the Japanese setup guide for deployment, user enrollment, and the complete list of script properties. The web interface defaults to English and can be switched to Japanese.

To set the language of new history records and application logs, save English or Japanese in the administration page. The equivalent script property is `PRESENCE_OUTPUT_LANGUAGE` (`en` or `ja`).

Keep OAuth credentials, tokens, live deployment URLs, and household data in your own Apps Script project settings. Do not commit them.

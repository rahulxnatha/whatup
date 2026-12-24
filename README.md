# WhatUp — a private text messenger pilot

No calls, contacts upload, passwords in Google Sheets, or public chat directory. A member invite and each device link can be redeemed once. New browsers see the same account's complete direct and group inbox. The local password encrypts the browser's saved session token; it is **not** an account password and cannot recover a device. Text reaches Google Sheets in readable form; the owner can read it. **No end-to-end encryption**. Use only for low-stakes chat with people who know this.

## Which version is this?

- The [GitHub Pages pilot](https://rahulxnatha.github.io/whatup/) is served from [`gh-pages`](https://github.com/rahulxnatha/whatup/tree/gh-pages). It is invite-only and does **not** have closed-app push notifications.
- The instructions below are for the **separate Node.js relay kit on `main`**, not the GitHub Pages deployment. Running that version requires its own Google Sheet and an HTTPS relay. It has not been deployed as part of the Pages pilot. Do not use your Split spreadsheet. Keep the WhatUp Sheet owner-only; do not share it with participants. No costs or hosting account are included or assumed.

## 1. Prepare the relay's local settings

You'll need Node.js 22+ and npm. Extract the ZIP, open a terminal in the folder, and run:

    npm ci
    node keys.mjs > .env

Open .env in a text editor. Replace YOUR_EMAIL in VAPID_SUBJECT with a technical contact email. Never share the private key, the relay secret, or .env. Keep the same VAPID keys between deploys; replacing them requires browsers to register again. No secrets are preloaded.

## 2. Connect the private Sheet

1. Under your RXN Google account, create a **new blank Google Sheet** named WhatUp Data.
2. Go to **Extensions → Apps Script**. Paste the supplied Code.gs content (named Code.gs.txt in the downloadable kit) in the editor's Code.gs, then save.
3. Under **Project settings → Script properties**, add **WHATUP_RELAY_SECRET** with the matching value from .env. Do not paste any other key there.
4. Reload the Sheet. Select **WhatUp → Set up private chat**, authorize it and choose your display name and @username. Copy the one-time owner code somewhere private until you join. Keep the Sheet itself private.
5. In Apps Script select **Deploy → New deployment → Web app**. Set **Execute as: Me** and **Who has access: Anyone**, if available, because the relay calls it without a Google session. The raw endpoint returns no chat without the server-only relay secret, and chat operations also require a valid member session. If your Workspace does not allow this setting, stop rather than making the Sheet public.
6. Put the returned deployment URL ending in /exec into .env as APPS_SCRIPT_URL.

## 3. Test before inviting friends

- **Local Windows test:** run `npm start` and open http://localhost:8787 in Edge or Chrome. Paste your one-time owner code, choose a browser password, and allow notifications. Use an invite for a second browser profile to test a direct message and both read receipts. Localhost is only reachable by your computer.
- **Phones and friends:** run the same Node app on an HTTPS host or behind your own HTTPS reverse proxy. Set PUBLIC_ORIGIN to the exact HTTPS origin without a trailing slash, and HOST/PORT to your host's requirements. Keep the private environment variables in your host's secret settings. No developer-hosted public server was created. Share the HTTPS app URL (not the Apps Script URL or an invite link) for the WhatsApp cover preview. Preview crawlers need to reach the app landing page and cover; chat data stays invite-only. Don't enter your owner code on a host you don't control.
- **Android / desktop:** open the app in a supported browser, join and tap Enable notifications.
- **iPhone / iPad:** Add to Home Screen, open WhatUp from its icon, enter the invite code if the install did not retain the link, then allow notifications. iOS/iPadOS Web Push requires the Home Screen web app.
- With the other browser's WhatUp window **closed**, send a message. Confirm its notification arrives and opens the inbox. When the recipient opens the chat, verify the sender gets blue double ticks. Group ticks turn blue after every other member opens the message. A gray single tick means saved, not that a notification was delivered.
- If notification permission is denied or revoked, the inbox stays locked. Browser/OS settings, Internet, and power-saving or Focus mode can still delay or suppress push.
- Test Settings → Link another browser. The link expires after ten minutes; it signs into the entire account, not a single chat. Passwords stay local and are not transferred. The owner can reissue a member invite if needed.
- If joining while a browser already has a WhatUp account, unlock the existing account or use a separate browser profile. In-app Sign out revokes that browser's session. If a device is lost, disable the member in People to immediately block chat access, or set Revoked TRUE on the applicable session row in Sessions. Don't share session hashes, push addresses, or the owner code.

## Verification and limits

The kit includes local tests for core chat, read receipts, membership and linked-browser behavior. Actual delivery on a phone requires your real HTTPS deployment and your permission; it has not been verified in this environment. Push alerts deliberately omit message text. The app is limited to 24 members, 10,000 stored messages, and 2,000 characters per message. It is polling-based when open, and server-triggered via Web Push when closed. Not built for public or confidential use.

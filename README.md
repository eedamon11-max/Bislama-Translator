# Bislama Translator v2

Chinese ⇄ Vanuatu Bislama translator, with activation-code/device binding, word-level explanations, speech-rate controls, and an admin page.

## Features
- Translation prompts tuned for natural everyday Vanuatu Bislama, with daily/formal/workplace/firm styles.
- Bislama → Simplified Chinese and Chinese → Bislama.
- Click an individual result word to request a contextual Chinese explanation.
- Browser speech input and speech output, with adjustable playback speed.
- One-time activation codes bound to a browser/device token; admin can issue, list, revoke, and reset codes.
- PostgreSQL stores hashed activation codes and hashed device tokens.

## Required environment variables
- `OPENAI_API_KEY`: OpenAI API key (server-side only).
- `OPENAI_MODEL`: model name available to your API account (default `gpt-4.1-mini`).
- `DATABASE_URL`: Render PostgreSQL **Internal Database URL**.
- `ADMIN_SECRET`: a private random secret of at least 32 characters. Never put it in GitHub or the browser.
- `DATABASE_SSL`: leave unset/false when using Render's internal URL in the same region. Set `true` only if your connection requires TLS.

## Deploy on Render
1. Create a Render PostgreSQL database. For permanent production data, select a paid database plan; Render Free Postgres expires after 30 days.
2. Put the web service and database in the same Render region. Copy the database's **Internal Database URL** from the database Connect page.
3. In the existing Web Service → Environment, add `DATABASE_URL`, `ADMIN_SECRET`, and ensure `OPENAI_API_KEY` and `OPENAI_MODEL` remain present. Keep all values private.
4. Push this project to the existing GitHub repository and let the existing Render service deploy. Build command may be `npm install`; Start command is `npm start`.
5. Open `/admin.html`, enter `ADMIN_SECRET`, create activation codes, and share each generated code with one person/device.
6. Open the normal site URL. Enter an activation code on the device that should be bound.

## Local development
Node.js 18+ is required. Run `npm install`, set the environment variables above, then `npm start`.

## Device-binding limitation
The app binds an activation code to a high-entropy token stored in that browser's local storage. This prevents normal reuse on another browser/device, but it is not hardware-level DRM. Clearing site data, changing browser profiles, or reinstalling the browser can remove the token; an administrator must reset that code's binding. Someone who deliberately copies the token can clone the browser authorization.

## Speech limitation
Speech recognition and speech synthesis are provided by the browser/device. There is no guarantee that a dedicated Vanuatu Bislama voice exists on a given phone. The speed selector changes playback rate, not the quality or accent of the system voice.

## Billing
OpenAI API calls are billed separately from a ChatGPT subscription. Render database/hosting charges are separate too.

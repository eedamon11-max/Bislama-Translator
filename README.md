# Bislama Translator

A Chinese ⇄ Vanuatu Bislama progressive web app (PWA), with speech-to-text input and spoken output.

## Included
- Chinese → Bislama and Bislama → Chinese
- Daily, formal, business, and firm tone presets
- Browser microphone speech recognition
- Text-to-speech playback
- Copy translation
- Installable PWA shell

## Important: deployment is required
This ZIP is the complete application source, but it is not yet a publicly hosted app. To use it on an iPhone from anywhere, deploy it to a server with HTTPS and configure an OpenAI API key on the server. Never put the API key in `public/` or in browser JavaScript.

## Run locally
Requires Node.js 18 or newer.

1. Extract this ZIP.
2. In this folder run `npm install`.
3. Copy `.env.example` to `.env` and set your API key and model.
4. Load the environment variables, then run `npm start`.
   - macOS/Linux example: `export OPENAI_API_KEY="your-key"; npm start`
   - Windows PowerShell: `$env:OPENAI_API_KEY="your-key"; npm start`
5. Open `http://localhost:3000`.

Microphone access generally requires HTTPS, except on localhost. Browser speech recognition availability and Bislama voice support vary by device/browser. Bislama may be spoken using the browser's default voice if a dedicated Bislama voice is unavailable.

## Hosting
Deploy the Node.js project to a Node-capable hosting service. Set `OPENAI_API_KEY` as a private environment variable and optionally set `OPENAI_MODEL`. Enable HTTPS. Do not commit `.env` or expose the API key.

## Cost and privacy
Translation calls use the OpenAI API and are billed separately from a ChatGPT subscription. Speech recognition and speech playback are provided by the browser/device and may be processed by its speech service. The app sends text entered for translation to the configured server and OpenAI API.

# Bislama Translator V3

Smart Chinese / English / Vanuatu Bislama translator with image understanding, translation history and user-confirmed personal learning memory.

## V3 features
- Automatically detects Chinese input and lets the user choose English or Vanuatu Bislama as the target.
- Automatically translates English and Vanuatu Bislama into Simplified Chinese.
- Press-and-hold speech input (release to stop). Speech playback / TTS has been removed.
- Camera capture or image upload. AI identifies visible objects, food, animals, signs and other content, transcribes legible text, identifies its language, and translates it according to the same language rules.
- Clear (×) button clears both source text and the current translation.
- Translation history stored in PostgreSQL, scoped to the activated device; supports viewing, reuse, individual deletion and clearing all.
- Personal learning memory: only translations explicitly confirmed by the user are saved. Relevant confirmed examples are supplied to later translation prompts. This is retrieval-based personalization, not automatic model retraining.
- Existing activation-code/device binding and admin page retained.
- Existing word explanation endpoint retained.

## Environment variables
Keep the existing Render environment variables:
- `OPENAI_API_KEY`
- `OPENAI_MODEL` (default `gpt-4.1-mini`; use a vision-capable model available to your API account)
- `DATABASE_URL`
- `DATABASE_SSL`
- `ADMIN_SECRET`
- `PORT` (normally supplied by Render)

The V3 server creates `translation_history` and `learning_memory` tables automatically at startup. Existing `activation_codes` data is not dropped or reset. Keep the same PostgreSQL database and the same `ADMIN_SECRET`.

## Deploy to the existing Render service
1. Back up/download the current GitHub repository before replacing files.
2. Unzip this project.
3. In the existing GitHub repository, replace the contents with the contents of the `bislama-translator` folder. Do not create a nested `bislama-translator/bislama-translator` folder.
4. Commit the changes to the same branch connected to the existing Render Web Service.
5. In Render, wait for the deploy to finish. Build command: `npm install`; Start command: `npm start`.
6. Do not change or delete the existing Render PostgreSQL database or environment variables.
7. Open the site and refresh it. If an old page is cached, close the site, reopen it, and refresh; the service worker cache name has been changed for V3.
8. Existing device activation should continue to work. If the browser lost its local device token, ask the administrator to reset that activation code before activating again.

## Important notes
- Image recognition requires a vision-capable model and OpenAI API billing. A ChatGPT subscription does not include API usage.
- The server compresses uploaded images in the browser before sending them. Supported input types are common browser-readable image formats; the server accepts JPEG, PNG and WebP data URLs after conversion.
- Translation history and personal learning records are stored in the same PostgreSQL database, tied to the hashed activated-device token. They are not shared across devices.
- User learning is opt-in: click “确认并学习此翻译”, review/edit the translation, then save. The system retrieves up to 30 recent confirmed examples for later translations; it does not retrain the model.
- Do not paste API keys, database URLs, or the admin secret into public files or chat.

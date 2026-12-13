# Bislama Translator V4

Chinese / English / Vanuatu Bislama translator with local-style translation guidance, user-confirmed translation memory, press-and-hold speech input, photo OCR translation, translation history, activation and admin tools.

## V4 changes
- Photo panel has a **Close photo** button. It clears the photo, preview, OCR result, translation overlay and selected file so it no longer remains on screen.
- Photo workflow is OCR + translation only. It does not describe or identify objects, food, animals, people, logos or scenes.
- The translation is overlaid at the bottom of the photo; recognized source text and translation are also shown below the photo.
- Removed the promotional "SMART TRANSLATION · VANUATU" header text and redundant "智能翻译" explanatory copy.
- Fixed Unicode word splitting in the translation result so words are not lost or broken when made clickable.
- Improved the translation instructions to prioritize idiomatic, locally understandable Port Vila / Vanuatu Bislama, context, tone and user-confirmed examples. This is prompt/retrieval improvement, not model fine-tuning.
- Existing activation codes, PostgreSQL tables, history, learning memory and admin page are retained.

## Deployment to existing GitHub + Render service
1. Back up the existing GitHub repository.
2. Unzip this package. Upload the **contents** of the `bislama-translator` folder to the root of the existing repository. Do not create a nested `bislama-translator/bislama-translator` folder.
3. Replace the existing files, keeping their paths. The key files are `server.js`, `public/index.html`, and `public/sw.js`. Also replace `README.md` and `package.json` with the supplied versions if they differ.
4. Commit the changes to the same branch connected to the existing Render Web Service.
5. In Render, wait for `Deploy succeeded`. Build command should be `npm install`; Start command `npm start`.
6. Do not delete or recreate the existing Neon/PostgreSQL database, activation codes, or Render environment variables. Keep `OPENAI_API_KEY`, `OPENAI_MODEL`, `DATABASE_URL`, `DATABASE_SSL`, `ADMIN_SECRET`.
7. Open the site in Safari and refresh. The V4 service-worker cache name is changed to force old cached assets to be replaced. If needed, close and reopen Safari.
8. Test text translation, word explanation, microphone press-and-hold, photo OCR + translation, Close photo, history, learning memory and activation.

## Notes
- Photo OCR uses a vision-capable model through the OpenAI API. `OPENAI_MODEL` must be a vision-capable model available to the API account.
- API usage is billed separately from a ChatGPT subscription.
- The photo overlay displays the translated text in a readable strip over the bottom of the photo. It does not replace each original word at its exact position.
- User-confirmed learning memory retrieves relevant saved examples; it does not retrain the underlying model.

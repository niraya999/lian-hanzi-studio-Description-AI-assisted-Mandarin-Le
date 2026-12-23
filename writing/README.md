# Mandarin Writing refresh

This is an enhancement of the existing `#writing` section in the LHS member shell. It does not create a second app or change Eduverse exam records.

- Free text preview continues using the existing dictionary and Pinyin path. Old previews are removed when the source is edited. Read aloud uses the site's Mandarin-only voice selector. Text and session practice are cleared on sign-out.
- Stroke practice supports simplified and traditional characters. Guided mode accepts only correctly ordered strokes and shows hints after two misses; Test mode removes outline and hints, and counts mistakes without awarding official proficiency scores.
- 125 starter characters are included from Hanzi Writer Data 2.0.1. If a character is not included, the learner may explicitly request that one character from the pinned public character-data CDN, without credentials or referrer; no draft or full phrase is sent.
- Engine: Hanzi Writer 3.7.3, MIT, https://github.com/chanind/hanzi-writer ; original unmodified minified bundle and license in `vendor/hanzi/`.
- Character data: https://github.com/chanind/hanzi-writer-data, derived from Make Me a Hanzi, Arphic Public License (license included at `vendor/hanzi/ARPHICPL.TXT`). Stroke guides are general reference, not an official HSK or Taiwan Ministry of Education scoring standard.
- No D1/schema changes. Progress is session-only; no student records or exam scores are touched.

Verification: `node --test scripts/hanzi-writing.test.mjs`; optional automated browser fixture: `CHROMIUM=/path/to/chromium node scripts/hanzi-writing-browser.mjs` (requires Playwright). The fixture tests actual Hanzi Writer stroke input, responsive widths, lookup preview, and sign-out clearing, without touching production student records. Physical touchscreen/audio remain separate from simulated browser tests.

Free Draw and Pinyin input (v2): a blank canvas accepts mouse/finger strokes and ranks approximate shape candidates from the 125 starter characters. Same stroke count and order are used; recognition is a suggestion, not a score. Undo/Clear and candidate selection operate without transmitting drawing data. Pinyin uses a local CC-CEDICT-derived list (see PINYIN-DATA-LICENSE.txt), typed with or without tone marks, and resolves words or successive syllables into Traditional or Simplified candidate text. No external request is made when the user types Pinyin or draws.

Hanzi Studio v3 separates Dictionary, Translator and Writing Practice. The starter dictionary includes 1,077 CC-CEDICT entries; full lookups lazily download the pinned public dictionary without uploading query text. Pinyin and handwriting use the common text composer. The translator shows Chinese, Pinyin and translated output; uses on-device translation when available, otherwise authenticated same-origin dedicated worker `/api/hanzi-translate` (see hanzi-translate/). No billing upgrades, student records, or exam changes.

Hanzi Studio v4 removes the large legacy editor, character counter, preview/lookup buttons and always-visible input pads. Dictionary has one compact search field with debounced local lookup and automatic full-dictionary loading; optional handwriting appears on demand. Translator has language selectors above its source text, optional Pinyin/handwriting for Chinese input, and an explicit Translate action. Writing Practice is separate. No change to backend or data.

### Free Draw practice
Writing Practice opens directly to a free drawing pad. Ranked local suggestions include exact CC-CEDICT Pinyin and English definitions, plus concise local Indonesian learning glosses; select one for audio or open Stroke Order to practice it directly; if none was selected, the first ranked suggestion is used. Recognition is approximate and limited to 125 starter characters. No grade or record is saved. Guided/Test remain in Stroke Order.

Hanzi Studio pronunciation prefers an identifiable female Mandarin system voice. If absent, the user sees a fallback notice or missing-voice message; other LHS audio retains its pinned voice. No external TTS endpoint or new billing.

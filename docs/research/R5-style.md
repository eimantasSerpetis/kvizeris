# R5: Game style and presentation

Short style guide for later UI slices. [E] = direct from the cited source, [I] = my inference or design choice.

## 1. Reference party quiz games: who looks where
[E] Kahoot keeps the question and the answer choices off the phones on purpose: players "must look up to the questions and answers displayed at the front", and a leaderboard is flashed after every question with points for a correct answer and its speed (kahoot.com blog, 2015).
[E] Fibbage XL is the inverse: 2-8 players, an obscure fact with one blank, each player types a lie, all answers are shown anonymously, then everyone votes for the truth; a game runs about 15 minutes (jackboxgames.com).
[I] Rules for Kvizeris: the TV owns question, timer, reveal and score; the phone owns input only and never repeats the answer text in classic mode. Pace: read 3-8 s, answer window 10-20 s, reveal 5-6 s, scoreboard 5-8 s, so about 15 minutes for 10-12 questions.

## 2. Visual identity
Palette [I], ordered so that red and green are never the only difference between two states (Colour Universal Design principle 2): ink #0E1B2A, panel #17293D, paper #F5F7FA, brand #6C4CE0, accent #35C6E8, correct #2FBF71, wrong #E4572E, timer #FFC145, muted #8A9BAE.
Font 1: Inter, SIL Open Font License 1.1. Lithuanian is in its published language list and its glyph table carries the whole set: ą U+0105, č U+010D, ę U+0119, ė U+0117, į U+012F, š U+0161, ų U+0172, ū U+016A, ž U+017E [E].
Font 2 (optional, logo only): Jonova, SIL OFL 1.1, a sans-serif made for Lithuanian and open-sourced in 2024; licence and Lithuanian purpose confirmed, per-code-point coverage NOT verified in this run [unverified].
Self-host the .woff2 files inside the project and load no remote font URL, matching D002. Stack: Inter, system-ui, sans-serif.
TV type [I]: question 64-72 px, answer tiles 36-44 px, names and labels 24-28 px, room code 96 px and up; weights 600-800, no light weights. Android's TV guideline sets a 12sp floor and an 18sp default for 10-foot viewing [E]; a browser on a 1080p TV needs far larger. Keep text contrast at 7:1 or better; never set type straight on a photo without a solid panel behind it.

## 3. Screens to plan for
TV: (1) lobby, room code plus QR, host address, joining names; (2) question, "Klausimas 3 iš 12", question text, four tiles, countdown ring, "Atsakė 7 iš 9"; (3) reveal, correct tile highlighted and points gained; (4) scoreboard, top five with movement arrows; (5) fibbage reveal, every fake answer with vote counts; (6) final podium, top three then the full list.
Phone: (1) join, code entry or QR landing; (2) nickname plus avatar pick; (3) waiting for the host; (4) answer buttons, no question text; (5) locked-in "Laukiama kitų atsakymų"; (6) fibbage, write a lie then vote; (7) own result and own score.

## 4. Tone and copy
Buttons use the infinitive and invitations use the 2nd-person singular imperative; no formal "Jūs", no walls of exclamation marks [I]. Example strings: Prisijungti / Kambario kodas / Įvesti slapyvardį / Pradėti žaidimą / Atsakyti / Klausimas 3 iš 12 / Laukiama kitų atsakymų / Teisingas atsakymas / Rezultatai / Taškai / Kitas klausimas / Laimėtojas / Žaidimas baigtas.
Fibbage mode strings: Sugalvok įtikinamą melą / Balsuok už teisingą atsakymą / Tai tiesa ar kažkieno melas? / Surinkai 400 taškų / Pirmas, Antras, Trečias. Bluff copy teases the lie, never the player.
Fibbage facts (D044, S23) are surprising, concrete and genuinely hard to guess, with dry humour and a notch bolder adult/NSFW situations where they stay tasteful (innuendo, bodily facts, debauchery, historical smut; never explicit, never slurs or harassment, never illegal); the truth is always a verifiable fact with a short answer, and bluff copy teases the lie, never the player.
Questions read aloud: one sentence, about 25 words at most, no abbreviations or symbols, no "kuris iš šių" lists, and numbers spelled out where the spoken form is unambiguous [I].

Proper names (D047): titles of works (film, song, album, book, game, painting, sculpture) stay in their original language inside the Lithuanian sentence and are never translated into Lithuanian. Foreign person and character names keep their traditional Lithuanian form (Džeimsas Kameronas, Haris Poteris); foreign place and country names stay Lithuanian (Vokietija, Lenkija); Lithuanian names stay Lithuanian. A foreign work title stays uninflected in Lithuanian quotes and the sentence around it carries the case; foreign person, character and place names in their Lithuanian form take ordinary Lithuanian case endings. Example: correct — Kas režisavo filmą „Titanic“?; wrong — Kas režisavo filmą „Titanikas“? (the title is translated; keep „Titanic“).

## 5. Feedback and polish
CSS can carry all of it: tile fill and scale on select, countdown through stroke-dashoffset on a ring, score bars growing on a width transition, podium rising, a shake on a wrong answer [I]. Wrap every animation in @media (prefers-reduced-motion: reduce) [E].
Sound: a tick in the last three seconds, one short success tone, one short failure tone, a fanfare on the podium. Plain tones can be synthesised with the Web Audio API, so no audio files are needed; anything richer needs bundled files, and browsers may hold audio back until a user gesture [I].

## 6. Player identity, up to 15 players
Never identify by colour alone [E, CUD rule 2]. Give each player a numbered badge, an avatar shape and a hue: five hues x three shapes = 15 combinations, always drawn beside the nickname [I]. Space the hues in lightness too, so neighbours still differ on a washed-out projector.

## Sources
https://kahoot.com/blog/2015/07/16/the-importance-of-looking-up-2/ | https://www.jackboxgames.com/games/fibbage-xl/ | https://rsms.me/inter/ | https://github.com/rimas-kudelis/jonova | https://jfly.uni-koeln.de/color/ | https://android.googlesource.com/platform/frameworks/base/+/114aeea/docs/html/design/tv/style.jd | https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion

## Recommendation
1. The TV shows question, timer, reveal and score; phones are input only.
2. Use self-hosted Inter (OFL 1.1), Lithuanian glyphs confirmed, with the palette above and colour always paired with shape or text.
3. Pace each question at a 10-20 s answer window, a 5-6 s reveal and a 5-8 s scoreboard; build the six TV states and seven phone states in section 3.
4. Copy the strings in section 4 verbatim as the base of the Lithuanian text file, and keep all motion CSS-only behind a reduced-motion guard.
5. Two things stay unverified: Jonova's per-code-point coverage, and whether a 15-player scoreboard reads at 24-28 px on a real TV.

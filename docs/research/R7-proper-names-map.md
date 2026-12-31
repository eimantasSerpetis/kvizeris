# R7: Proper-names map for `data/questions/kinas.json` (S28 phase 1)

Rule applied: **D047 (revised)** — every film title goes back to its original language inside
the Lithuanian sentence; person, character, team and place names keep their traditional
Lithuanian form. Wording and examples from R5 section 4 and the S27 prompt rule.

Pack: `data/questions/kinas.json` (600 questions: 360 `multiple_choice`, 120 `true_false`,
120 `fibbage`). Edit made by hand (no LLM call, no budget used against D043).

## 1. What changed

- **552 of 600 questions changed**; 48 untouched (they carry no translated title).
- Fields edited: `prompt`, `choices`, `answers`, `source.text`. Every `id`, `category`,
  `difficulty`, `type`, `choices` length, `answers[0]` membership, fibbage `___` and the
  `source` wording stayed intact; key order and file formatting are unchanged.
- Quoted titles stay uninflected inside `„…“`; the Lithuanian sentence around the quote
  carries the case (e.g. `Kas režisavo filmą „Titanic“?`, `Džeimsas Kameronas teises į
  „The Terminator“ pardavė…`).
- Unquoted titles in `choices`/`answers` were replaced as whole strings (`Nemo ieškant` ->
  `Finding Nemo`, `Automobiliai` -> `Cars`, `Žaislų istorija` -> `Toy Story`,
  `Žmogus-voras` -> `Spider-Man`, `Geležinis žmogus` -> `Iron Man`, `Supermenas` ->
  `Superman`, `Betmenas` -> `Batman`, `Kapitonas Amerika` -> `Captain America`,
  `Indiana Džounsas` -> `Indiana Jones`, `Ledynmetis` -> `Ice Age`, `Bembis` -> `Bambi`,
  `Pinokis` -> `Pinocchio`, `Fantazija` -> `Fantasia`, `Džiunglių knyga` -> `The Jungle
  Book`, `Gražuolė ir pabaisa` -> `Beauty and the Beast`, `Vabalų gyvenimas` -> `A Bug's
  Life`, `Monstrų biuras` -> `Monsters, Inc.`, `E. T.` -> `E.T.`, `Gremlinai` ->
  `Gremlins`, `Kaip prisijaukinti drakoną` -> `How to Train Your Dragon`).
- Person and character names were **not** touched: `Džeimsas Kameronas`, `Stivenas
  Spilbergas`, `Haris Poteris` (character), `Šrekas` (character), `Žaibas Makvynas`,
  `Betmenas` and `Supermenas` where they name heroes, `Keršytojai` (team), `X žmonės`
  (team), `Hulkas`, `Toras`, `Korleonas`, `Gothamas`, `Hogvartsas`, `Hobitonas`,
  `Rivendelas`, `Gondoras`, `Mordoras`, `Arendelė`, `Niujorkas`, `JAV`, `Los Andželas`,
  `Pandora`, `Varšuva`, `Dvyliktasis rajonas`.
- Lithuanian titles stayed Lithuanian: `Tadas Blinda. Pradžia`, `Zero 3`,
  `Nereikalingi žmonės`.

## 2. Structural edits (beyond a string swap)

| id | field | before | after | why |
|---|---|---|---|---|
| `kinas-037` | prompt | `Kokia studija sukūrė „Keršytojų“ filmus?` | `Kokia studija sukūrė filmus „The Avengers“?` | the quoted title was inflected; the word order now carries the case |
| `kinas-047` | prompt | `Kokia studija sukūrė „Harį Poterį“?` | `Kokia studija sukūrė filmus „Harry Potter“?` | same: accusative title in quotes, replaced by `filmus „…“` |
| `kinas-048` | prompt | `Kokia studija sukūrė „Žiedų valdovą“?` | `Kokia studija sukūrė filmus „The Lord of the Rings“?` | same |
| `kinas-568` | prompt + answers | `…balete „___ ežeras“.` / `Gulbių` | `…balete „___ Lake“.` / `Swan` | the ballet title is `Swan Lake`, so the fibbage blank must sit inside the original title; the accepted answer is `Swan` |

## 3. Mapping (Lithuanian surface -> original title -> uses replaced)

174 distinct surfaces. A surface can be one quoted title, an inflected quote form kept in
the pack (`Žvaigždžių karų`, `Vėjo nuneštai`, `Terminatorių`, `Žiedų valdovo`), or a whole
`choices`/`answers` string. Uses are the replaced occurrences across all fields.

| Lithuanian surface | Original title | Uses |
|---|---|---|
| `Dvylika rūstybės vyrų` | 12 Angry Men | 2 |
| `Dvylika vergystės metų` | 12 Years a Slave | 2 |
| `2001: Kosminė odisėja` | 2001: A Space Odyssey | 9 |
| `Aštuoni su puse` | 8½ | 2 |
| `Vabalų gyvenimas` | A Bug's Life | 1 |
| `Mechaninis apelsinas` | A Clockwork Orange | 2 |
| `Svetimas` | Alien | 9 |
| `Viskas apie Ievą` | All About Eve | 3 |
| `Amadėjus` | Amadeus | 1 |
| `Amerikietiški sukčiai` | American Hustle | 1 |
| `Anatomija kritimo` | Anatomy of a Fall | 1 |
| `Apokalipsė dabar` | Apocalypse Now | 3 |
| `Atlantika` | Atlantique | 1 |
| `Avataras` | Avatar | 32 |
| `Babelis` | Babel | 1 |
| `Atgal į ateitį` | Back to the Future | 2 |
| `Bembis` | Bambi | 2 |
| `Betmenas` | Batman | 6 |
| `Šarvuotis Potiomkinas` | Battleship Potemkin | 1 |
| `Gražuolė ir pabaisa` | Beauty and the Beast | 1 |
| `Ben-Huras` | Ben-Hur | 2 |
| `Dviračių vagystė` | Bicycle Thieves | 2 |
| `Juodoji gulbė` | Black Swan | 7 |
| `Ašmenų bėgikas` | Blade Runner | 5 |
| `Narsuolė širdis` | Braveheart | 4 |
| `Kapitonas Amerika` | Captain America | 2 |
| `Automobiliai` | Cars | 10 |
| `Kasablanka` | Casablanca | 8 |
| `Kazino Royale` | Casino Royale | 2 |
| `Kinų kvartalas` | Chinatown | 4 |
| `Miesto šviesos` | City Lights | 8 |
| `Pilietis Keinas` | Citizen Kane | 7 |
| `Kietas riešutėlis` | Die Hard | 24 |
| `Ištrūkęs Džango` | Django Unchained | 2 |
| `Daktaras No` | Dr. No | 3 |
| `E. T.` | E.T. | 2 |
| `Plačiai užmerktos akys` | Eyes Wide Shut | 1 |
| `Emilija Peres` | Emilia Pérez | 1 |
| `Visi ateina pas Riką` | Everybody Comes to Rick's | 1 |
| `Fantazija` | Fantasia | 1 |
| `Kovos klubas` | Fight Club | 6 |
| `Dory ieškant` | Finding Dory | 2 |
| `Nemo ieškant` | Finding Nemo | 29 |
| `Rambas` | First Blood | 4 |
| `Tik tavo akimis` | For Your Eyes Only | 2 |
| `Forrestas Gampas` | Forrest Gump | 23 |
| `Rusija su meile` | From Russia with Love | 1 |
| `Ledinė širdis` | Frozen | 24 |
| `Metalinis apvalkalas` | Full Metal Jacket | 1 |
| `Gladiatorius` | Gladiator | 12 |
| `Auksinė akis` | GoldenEye | 2 |
| `Auksinis pirštas` | Goldfinger | 3 |
| `Vėjo nunešta` | Gone with the Wind | 9 |
| `Vėjo nuneštai` | Gone with the Wind | 1 |
| `Gravitacija` | Gravity | 11 |
| `Gremlinai` | Gremlins | 1 |
| `Hamletas` | Hamlet | 1 |
| `Haris Poteris` | Harry Potter | 12 |
| `Haris Poteris ir paslapčių kambarys` | Harry Potter and the Chamber of Secrets | 1 |
| `Haris Poteris ir Ugnies taurė` | Harry Potter and the Goblet of Fire | 1 |
| `Haris Poteris ir išminties akmuo` | Harry Potter and the Philosopher's Stone | 13 |
| `Haris Poteris ir Azkabano kalinys` | Harry Potter and the Prisoner of Azkaban | 1 |
| `Tiksliai vidurdienį` | High Noon | 2 |
| `Jo mergina penktadienį` | His Girl Friday | 1 |
| `Kaip prisijaukinti drakoną` | How to Train Your Dragon | 3 |
| `Ledynmetis` | Ice Age | 7 |
| `Pradžia` | Inception | 27 |
| `Indiana Džounsas` | Indiana Jones | 3 |
| `Insomnija` | Insomnia | 1 |
| `Geležinis žmogus` | Iron Man | 8 |
| `Tai nuostabus gyvenimas` | It's a Wonderful Life | 1 |
| `Nasrai` | Jaws | 1 |
| `Džonas Vikas` | John Wick | 3 |
| `Džokeris` | Joker | 11 |
| `Juros periodo parkas` | Jurassic Park | 15 |
| `Nužudyti Bilą` | Kill Bill | 2 |
| `Saldus gyvenimas` | La Dolce Vita | 2 |
| `Licencija žudyti` | Licence to Kill | 2 |
| `Madagaskaras` | Madagascar | 17 |
| `Meri Popins` | Mary Poppins | 1 |
| `Mano puiki dama` | My Fair Lady | 1 |
| `Mano kaimynas Totoro` | My Neighbor Totoro | 7 |
| `Monstrų biuras` | Monsters, Inc. | 1 |
| `Mėnulio šviesa` | Moonlight | 1 |
| `Žiaurusis mėnulis` | Moonraker | 1 |
| `Į šiaurę per šiaurės vakarus` | North by Northwest | 1 |
| `Kartą Holivude` | Once Upon a Time in Hollywood | 1 |
| `Vieną kartą Holivude` | Once Upon a Time in Hollywood | 1 |
| `Kartą laukiniuose Vakaruose` | Once Upon a Time in the West | 2 |
| `Skrydis virš gegutės lizdo` | One Flew Over the Cuckoo's Nest | 2 |
| `Skausmas ir šlovė` | Pain and Glory | 1 |
| `Parazitas` | Parasite | 17 |
| `Pinokis` | Pinocchio | 1 |
| `Karibų piratai` | Pirates of the Caribbean | 3 |
| `Vargšeliai` | Poor Things | 1 |
| `Psichas` | Psycho | 23 |
| `Bulvarinis skaitalas` | Pulp Fiction | 3 |
| `Langas į kiemą` | Rear Window | 1 |
| `Rokis` | Rocky | 4 |
| `Romėnų atostogos` | Roman Holiday | 1 |
| `Kambarys` | Room | 1 |
| `Virvė` | Rope | 1 |
| `Gelbėkite eilinį Rajaną` | Saving Private Ryan | 1 |
| `Šindlerio sąrašas` | Schindler's List | 10 |
| `Septyni` | Seven | 8 |
| `Septyni samurajai` | Seven Samurai | 5 |
| `Šrekas` | Shrek | 25 |
| `Šrekas 2` | Shrek 2 | 2 |
| `Dainuodamas lietuje` | Singin' in the Rain | 4 |
| `Skajfol` | Skyfall | 1 |
| `Snieguolė ir septyni nykštukai` | Snow White and the Seven Dwarfs | 4 |
| `Soliaris` | Solaris | 21 |
| `Kai kurie mėgsta karštą` | Some Like It Hot | 1 |
| `Žmogus-voras` | Spider-Man | 5 |
| `Stebuklingi Šihiros nuotykiai` | Spirited Away | 1 |
| `Žvaigždžių karai` | Star Wars | 31 |
| `Žvaigždžių karų` | Star Wars | 2 |
| `Žvaigždžių karai: imperija kontratakuoja` | Star Wars: The Empire Strikes Back | 1 |
| `Saulės kelias` | Sunrise | 1 |
| `Saulėlydžio bulvaras` | Sunset Boulevard | 4 |
| `Supermenas` | Superman | 6 |
| `Taksi vairuotojas` | Taxi Driver | 20 |
| `Afrikos karalienė` | The African Queen | 1 |
| `Didysis miegas` | The Big Sleep | 3 |
| `Paukščiai` | The Birds | 17 |
| `Kodas Da Vinčis` | The Da Vinci Code | 6 |
| `Tamsos riteris` | The Dark Knight | 17 |
| `Krikštatėvis` | The Godfather | 36 |
| `Krikštatėvis II` | The Godfather Part II | 1 |
| `Geroji, blogoji ir bjaurioji` | The Good, the Bad and the Ugly | 1 |
| `Rūstybės vynuogės` | The Grapes of Wrath | 3 |
| `Didysis diktatorius` | The Great Dictator | 1 |
| `Žaliasis kilometras` | The Green Mile | 1 |
| `Hobitas` | The Hobbit | 13 |
| `Bado žaidynės` | The Hunger Games | 14 |
| `Džiazo dainininkas` | The Jazz Singer | 2 |
| `Džiunglių knyga` | The Jungle Book | 1 |
| `Karaliaus kalba` | The King's Speech | 2 |
| `Liūtas karalius` | The Lion King | 25 |
| `Žiedų valdovas` | The Lord of the Rings | 37 |
| `Žiedų valdovo` | The Lord of the Rings | 2 |
| `Žiedų valdovas: Brolija` | The Lord of the Rings: The Fellowship of the Ring | 4 |
| `Žiedų valdovas: Karaliaus sugrįžimas` | The Lord of the Rings: The Return of the King | 1 |
| `Nuostabieji septyni` | The Magnificent Seven | 1 |
| `Maltos sakalas` | The Maltese Falcon | 5 |
| `Matrica` | The Matrix | 18 |
| `Pianistas` | The Pianist | 8 |
| `Prestižas` | The Prestige | 5 |
| `Atpirkimas` | The Revenant | 5 |
| `Ieškotojai` | The Searchers | 1 |
| `Septintasis antspaudas` | The Seventh Seal | 1 |
| `Ištrūkimas iš Šošenko` | The Shawshank Redemption | 1 |
| `Švytėjimas` | The Shining | 8 |
| `Avinių tyla` | The Silence of the Lambs | 9 |
| `Sniego karalienė` | The Snow Queen | 1 |
| `Socialinis tinklas` | The Social Network | 5 |
| `Muzikos garsai` | The Sound of Music | 3 |
| `Substancija` | The Substance | 1 |
| `Terminatorių` | The Terminator | 1 |
| `Terminatorius` | The Terminator | 16 |
| `Trečiasis žmogus` | The Third Man | 1 |
| `Siera Madrės lobis` | The Treasure of the Sierra Madre | 3 |
| `Įprasti įtariamieji` | The Usual Suspects | 1 |
| `Burtininkas iš Ozo` | The Wizard of Oz | 12 |
| `Volstryto vilkas` | The Wolf of Wall Street | 1 |
| `Trys reklaminiai skydai netoli Ebingos, Misūrio` | Three Billboards Outside Ebbing, Missouri | 1 |
| `Titanikas` | Titanic | 37 |
| `Žaislų istorija` | Toy Story | 34 |
| `Žaislų istorija 2` | Toy Story 2 | 1 |
| `Troja` | Troy | 2 |
| `Saulėlydis` | Twilight | 2 |
| `Viki Kristina Barselona` | Vicky Cristina Barcelona | 1 |
| `Vakarų pusės istorija` | West Side Story | 3 |
| `Sparnai` | Wings | 2 |

(The `Žiedų valdovą` and `Keršytojų` and `Harį Poterį` surfaces are counted under the
structural edits in section 2, so they do not appear in this table.)

## 4. Left alone on purpose

### 4.1 Not titles of works

| String | Where | Why |
|---|---|---|
| `Auksinę palmę`, `Auksinį liūtą`, `Auksinė palmės šakelė`, `Auksinis lokys`, `Sidabrinis liūtas`, `Auksinę palmę` | prompts `kinas-328`, `kinas-338`, `kinas-340`, `kinas-349`, `kinas-422` | festival awards (Palme d'Or, Golden Lion, Golden Bear, Silver Lion), not film titles; D047 covers works only |
| `Pixar` | `kinas-282` | studio name |
| `Aš padarysiu jam pasiūlymą, kurio jis negalės ___`, `Rytoj bus kita ___`, `Na, niekas nėra ___` | `kinas-539`, `kinas-545`, `kinas-592` | quoted lines of dialogue with a fibbage blank, not titles |
| `Auksinė palmės šakelė` and the other award options in `kinas-328` choices | choices | award names, same reason |

### 4.2 Lithuanian titles

`Tadas Blinda. Pradžia`, `Zero 3`, `Nereikalingi žmonės` — Lithuanian films, stay as they are.

### 4.3 Names of people, characters, teams and places

Left Lithuanian everywhere, including inside otherwise-edited questions:
`Džeimsas Kameronas`, `Stivenas Spilbergas`, `Kristoferis Nolanas`, `Harisonas Fordas`,
`Haris Poteris` (the character, e.g. `kinas-004`, `kinas-379`, `kinas-418`), `Šrekas`
(the character, `kinas-026`, `kinas-049`, `kinas-221`), `Betmenas`/`Supermenas`/`Hulkas`/
`Toras` in `kinas-055` (heroes, not films), `Keršytojai` in `kinas-056`, `X žmonės`,
`Indiana Džounsas` in the `kinas-045` and `kinas-163` prompts, `Korleoniai`, `Korleonas`,
`Gothamas`, `Hogvartsas`, `Hobitonas`, `Rivendelas`, `Gondoras`, `Mordoras`, `Ozanas`,
`Arendelė`, `Niujorkas`, `Pietų Korėja`, `JAV`, `Los Andželas`, `Varšuva`, `Pandora`,
`Dvyliktasis rajonas`, `Soliaris` as the planet in `kinas-093` (`prie Soliaris planetos` —
the celestial body keeps the Lithuanian form, the film title in the choices is `Solaris`).

### 4.4 Already original-language strings (untouched)

`12 Angry Men`, `2001: A Space Odyssey`, `8½`, `Akira`, `Anora`, `Apocalypse Now`,
`Battleship Potemkin`, `Bicycle Thieves`, `Blade Runner`, `Following`, `Interstellar`,
`It's a Wonderful Life`, `Jaws`, `Kung Fu Panda`, `La Dolce Vita`, `La La Land`, `Memento`,
`Metropolis`, `North by Northwest`, `Nosferatu`, `Once Upon a Time in the West`,
`Pulp Fiction`, `Rear Window`, `Roma`, `Rope`, `Some Like It Hot`, `Spirited Away`,
`Sunset Boulevard`, `The Third Man`, `The Usual Suspects`, `Vertigo`.

## 5. Judgment calls a reviewer should check

1. **`Rambas` -> `First Blood`.** The 1982 film starring Stallone is `First Blood`, not
   `Rambo`. `kinas-067` and `kinas-229` name that film, so the original title is used.
2. **`Rambas`/`Rokis` as character names** stay Lithuanian in the prompts (`Džoną Rambą`,
   `Rokį Balboą`) — only the quoted titles changed.
3. **`Septyni` -> `Seven`.** Fincher's film is often stylised `Se7en`; the plain word is
   used so it reads aloud and matches the `Septyni samurajai` -> `Seven Samurai` pair.
4. **`Haris Poteris` inside quotes** is the film series title -> `Harry Potter`; the
   character in the running text stays `Haris Poteris`. Same split for `Šrekas`, `Betmenas`,
   `Supermenas`, `Indiana Džounsas`.
5. **`Žiaurusis mėnulis` -> `Moonraker`.** A Bond film with no widely used Lithuanian title;
   it is a wrong option in `kinas-260`, so the exact entry matters little.
6. **`Atlantika` -> `Atlantique`**, **`Sniego karalienė` -> `The Snow Queen`** (Andersen
   tale, English common title), **`Hamletas` -> `Hamlet`**.
7. **`Visi ateina pas Riką` -> `Everybody Comes to Rick's`** (the unproduced play behind
   `Casablanca`, `kinas-458`).
8. **`kinas-568`** now has a blank inside the title (`„___ Lake“`, answer `Swan`); the
   fibbage rule (`___` in the prompt, answer in `answers`) still holds.
9. **`Indiana Džounsas` as a choice value** in `kinas-045` is the film-series title next to
   `The Godfather`/`Titanic`/`Avatar`, so it became `Indiana Jones`; the prompt still calls
   the hero `Indiana Džounsas`.

## 6. Self-check scan

After the edit, the distinct quoted strings across `prompt`, `choices`, `answers` and
`source.text` are 169. Every one of them is either an original-language title, a
Lithuanian title (`Tadas Blinda. Pradžia`, `Zero 3`, `Nereikalingi žmonės`), a non-title
listed in section 4.1, or the `___ Lake` blank. No translated or inflected Lithuanian film
title remains quoted.

Word count: the longest prompt is 18 words (was 16 before the edit); the R5 ceiling of about
25 words is respected.

## 7. Checks run

- `npm run validate:questions` -> exit 0, all 10 packs valid.
- `npm run questions:check -- data/questions/kinas.json` -> `valid (600 questions, 1
  categories)`, exit 0.
- Structure diff against the pre-edit file: no key reordering, no changed `id`/`category`/
  `difficulty`/`type`, no changed array lengths, `answers[0]` still present in `choices`
  for every choice question, every fibbage prompt still contains `___`.

---

# R7: Proper-names map, phase 2 — `menas.json` + `kultura.json` (S29)

Rule applied: **D047 (revised)**, same method as S28 phase 1. Every work title (painting,
sculpture, engraving, opera, ballet, symphony/concert/oratorio, song cycle, book, poem, play,
epic, film) is back in its original language; person and character names keep the traditional
Lithuanian form (`Leonardas da Vinčis`, `Vincentas van Gogas`, `Mikelandželas`, `Servantesas`,
`Gėtė`, `Homėras`, `Prosperas Merimė`, `Dantė`), foreign place/country names stay Lithuanian
(`Ispanija`, `La Manča`, `Florencija`, `Atėnai`), Lithuanian works stay Lithuanian
(`Žalgirio mūšis`, `Birutė`, `Tautiška giesmė`, Čiurlionis works, `Metai`, `Anykščių šilelis`,
`Balta drobulė`, `Altorių šešėlyje`, `Mindaugas`, `Mažvydas` ...).

Hand edit, no LLM call, no budget used against D043: **$0.00**.

**Subtitle convention.** The original-language title is the form the work carries in
English-language reference works (English Wikipedia article title), which is the convention the
S28 map and the delegator's examples use: `The Scream`, `The Persistence of Memory`,
`Impression, Sunrise`, `Liberty Leading the People`, `Girl with a Pearl Earring`,
`The Last Supper`, `Mona Lisa`, `Guernica`, `Sunflowers`; where the work is known
internationally by its own-language title that form is used (`Le Déjeuner sur l'herbe`,
`Bal du moulin de la Galette`, `Symphonie fantastique`, `Má vlast`, `Boléro`, `La mer`,
`Daphnis et Chloé`, `Der Ring des Nibelungen`, `Die Walküre`, `Orfeo ed Euridice`, `Pietà`,
`Melencolia I`, `Eine kleine Nachtmusik`).

**Quote rule (R5 section 4).** A foreign title is uninflected inside `„…“` and the Lithuanian
sentence around it carries the case. In `menas.json` every title was already quoted; in
`kultura.json` most titles were **unquoted and inflected** (`Kas nutapė paveikslą Mona Liza?`,
`Kas parašė pjesę Hamletas?`), so the quotes were added around the original title and the
inflected Lithuanian form dropped (`Kas nutapė paveikslą „Mona Lisa“?`,
`Kas parašė pjesę „Hamlet“?`). Standalone `choices`/`answers` strings carry the bare original
title without quotes.

Scope of this pass (supervisor decision of 2026 on the S29 task): the phase-2 rule covers
**every translated work title** in both packs, quoted or unquoted. `menas.json` was fully
covered by its quoted titles; `kultura.json` was not (12 quoted titles in `kultura-577..588`
against ~230 questions with unquoted translated titles), so the unquoted titles of `kultura.json`
are included here. The same unquoted-title situation in the remaining packs is left for S30.

## 1. `data/questions/menas.json`

600 questions (360 `multiple_choice`, 120 `true_false`, 120 `fibbage`).
**183 questions changed, 417 untouched.** Fields edited: `prompt`, `choices`, `answers`,
`source.text`. Every `id`, `category`, `difficulty`, `type`, `choices` length, `answers[0]`
membership, fibbage `___` and the `source` wording stayed intact; key order and file formatting
are unchanged.

### 1.1 Mapping (quoted surface -> original title -> questions touched)

144 distinct quoted surfaces -> 138 distinct titles (plus `Don Juan` for the Strauss poem,
section 1.2). Uses are the number of edited questions that carry the surface.

| Lithuanian surface | Original title | Questions |
|---|---|---|
| `Amerikoniškoji gotika` | American Gothic | 1 |
| `Apassionata` | Appassionata | 1 |
| `Apolonas ir Dafnė` | Apollo and Daphne | 1 |
| `Astronomas` | The Astronomer | 1 |
| `Atėnų mokykla` | The School of Athens | 1 |
| `Baleto mokykla` | The Ballet Class | 1 |
| `Balta ant balto` | White on White | 1 |
| `Balžakas` | Balzac | 1 |
| `Bolero` | Boléro | 1 |
| `Borisas Godunovas` | Boris Godunov | 1 |
| `Brandenburgo koncertus` | Brandenburg Concertos | 1 |
| `Bronzinis raitelis` | The Bronze Horseman | 1 |
| `Bučinys` | The Kiss | 1 |
| `Dafnis ir Chloja` | Daphnis et Chloé | 1 |
| `Dama su kiaunėmis` | Lady with an Ermine | 1 |
| `Debesų vartai` | Cloud Gate | 1 |
| `Debesų vartus` | Cloud Gate | 1 |
| `Devintoji banga` | The Ninth Wave | 1 |
| `Didysis diktatorius` | The Great Dictator | 1 |
| `Diskobolas` | Discobolus | 2 |
| `Don Žuanas` | Don Giovanni | 3 |
| `Dovydas` | David | 3 |
| `Dvi Frida` | The Two Fridas | 1 |
| `Dviračių vagys` | Bicycle Thieves | 1 |
| `Dvylika įsiutusių vyrų` | 12 Angry Men | 1 |
| `Einantis žmogus` | Walking Man | 1 |
| `Fantastinė` | Symphonie fantastique | 1 |
| `Fantastinė simfonija` | Symphonie fantastique | 1 |
| `Figaro vedybos` | The Marriage of Figaro | 1 |
| `Fontanas` | Fountain | 2 |
| `Garsiausių tapytojų, skulptorių ir architektų gyvenimai` | Lives of the Most Excellent Painters, Sculptors, and Architects | 1 |
| `Geismo tramvajus` | A Streetcar Named Desire | 1 |
| `Geltonasis Kristus` | The Yellow Christ | 1 |
| `Geras žmogus iš Sečuano` | The Good Person of Szechwan | 1 |
| `Gernika` | Guernica | 3 |
| `Goldbergo variacijas` | Goldberg Variations | 1 |
| `Gulbių ežeras` | Swan Lake | 1 |
| `Hamletas` | Hamlet | 2 |
| `Hamleto` | Hamlet | 1 |
| `Iš Naujojo pasaulio` | From the New World | 1 |
| `Išlikimo atmintis` | The Persistence of Memory | 2 |
| `Judita nukerta Holoferno galvą` | Judith Slaying Holofernes | 1 |
| `Juodas kvadratas` | Black Square | 1 |
| `Juodąjį kvadratą` | Black Square | 1 |
| `Jūra` | La mer | 1 |
| `Kaligula` | Caligula | 1 |
| `Kalėdų oratorija` | Christmas Oratorio | 1 |
| `Karas ir taika` | War and Peace | 1 |
| `Karmen` | Carmen | 4 |
| `Kazokai rašo laišką Turkijos sultanui` | Reply of the Zaporozhian Cossacks | 1 |
| `Keturi metų laikai` | The Four Seasons | 1 |
| `Klyksmas` | The Scream | 4 |
| `Kompozicija VIII` | Composition VIII | 1 |
| `Kompozicija su raudona, mėlyna ir geltona` | Composition with Red, Blue and Yellow | 1 |
| `Kortų žaidėjai` | The Card Players | 1 |
| `Krikštatėvis` | The Godfather | 1 |
| `Laisvė vedanti liaudį` | Liberty Leading the People | 1 |
| `Laokoonas ir jo sūnūs` | Laocoön and His Sons | 1 |
| `Lohengrinas` | Lohengrin | 1 |
| `Lėlių namai` | A Doll's House | 1 |
| `Madam Baterflai` | Madama Butterfly | 1 |
| `Madona pievose` | Madonna of the Meadow | 1 |
| `Makbetas` | Macbeth | 1 |
| `Mano tėvynė` | Má vlast | 1 |
| `Mažoji undinėlė` | The Little Mermaid | 1 |
| `Medūzos plaustas` | The Raft of the Medusa | 1 |
| `Mergaitė su persikais` | Girl with Peaches | 1 |
| `Mergina su perlo auskaru` | Girl with a Pearl Earring | 2 |
| `Mergina su vandens ąsotėliu` | Young Woman with a Water Pitcher | 1 |
| `Mesijas` | Messiah | 1 |
| `Miegančioji gražuolė` | The Sleeping Beauty | 1 |
| `Mona Liza` | Mona Lisa | 5 |
| `Moteris su skėčiu` | Woman with a Parasol | 1 |
| `Mozė` | Moses | 1 |
| `Mąstytojas` | The Thinker | 1 |
| `Mėnulio sonatą` | Moonlight Sonata | 1 |
| `Naktininkai` | Nighthawks | 1 |
| `Naktinis sargyba` | The Night Watch | 2 |
| `Naktinė žvaigždė` | The Starry Night | 3 |
| `Napoleono karūnavimas` | The Coronation of Napoleon | 1 |
| `Nibelungo žiedas` | Der Ring des Nibelungen | 1 |
| `Odė džiaugsmui` | Ode to Joy | 1 |
| `Orfėjas` | L'Orfeo | 1 |
| `Pajacai` | Pagliacci | 1 |
| `Paskutinis teismas` | The Last Judgment | 1 |
| `Paskutinė vakarienė` | The Last Supper | 3 |
| `Pastoralinė` | Pastoral Symphony | 1 |
| `Pavasaris` | Primavera | 2 |
| `Paveikslai parodoje` | Pictures at an Exhibition | 2 |
| `Peras Gyntas` | Peer Gynt | 1 |
| `Persėjas su Medūzos galva` | Perseus with the Head of Medusa | 1 |
| `Petruška` | Petrushka | 3 |
| `Pienininkė` | The Milkmaid | 1 |
| `Pieta` | Pietà | 3 |
| `Pietūs ant žolės` | Le Déjeuner sur l'herbe | 2 |
| `Pikų dama` | The Queen of Spades | 1 |
| `Pragaro vartai` | The Gates of Hell | 1 |
| `Psichas` | Psycho | 1 |
| `Psicho` | Psycho | 1 |
| `Rašomonas` | Rashomon | 1 |
| `Revizorius` | The Government Inspector | 1 |
| `Rigoletas` | Rigoletto | 1 |
| `Romeo ir Džuljeta` | Romeo and Juliet | 3 |
| `Rytas pušyne` | Morning in a Pine Forest | 1 |
| `Salomėja` | Salome | 1 |
| `Sapnas` | The Dream | 1 |
| `Saulėgrąžos` | Sunflowers | 1 |
| `Saulėgrąžų` | Sunflowers | 1 |
| `Sekmadienio popietė didžiajame Žato salos parke` | A Sunday Afternoon on the Island of La Grande Jatte | 1 |
| `Septyni samurajai` | Seven Samurai | 1 |
| `Sevilijos kirpėjas` | The Barber of Seville | 1 |
| `Siksto madona` | Sistine Madonna | 1 |
| `Sniego audra prie jūros` | Snow Storm: Steam-Boat off a Harbour's Mouth | 1 |
| `Snieguolė ir septyni nykštukai` | Snow White and the Seven Dwarfs | 1 |
| `Spragtukas` | The Nutcracker | 1 |
| `Sukūrimas` | The Creation | 1 |
| `Taksistas` | Taxi Driver | 1 |
| `Tartiufas` | Tartuffe | 1 |
| `Titanas` | Titan | 1 |
| `Toska` | Tosca | 1 |
| `Traviata` | La traviata | 2 |
| `Trys seserys` | Three Sisters | 1 |
| `Ugnies angelas` | The Fiery Angel | 1 |
| `Ugnies paukštė` | The Firebird | 1 |
| `Uolų Mergelė` | Virgin of the Rocks | 1 |
| `Vaikinas su vaisių krepšiu` | Boy with a Basket of Fruit | 1 |
| `Vakaras Ukrainoje` | Evening in Ukraine | 1 |
| `Valkirija` | Die Walküre | 1 |
| `Vandens lelijos` | Water Lilies | 1 |
| `Varpų rinkėjos` | The Gleaners | 1 |
| `Veneros gimimas` | The Birth of Venus | 3 |
| `Vengriškąją rapsodiją` | Hungarian Rhapsody | 1 |
| `Vestuvės Kanoje` | The Wedding at Cana | 1 |
| `Vozekas` | Wozzeck | 1 |
| `Vyšnių sodas` | The Cherry Orchard | 1 |
| `Įspūdis. Saulėtekis` | Impression, Sunrise | 2 |
| `Šarvuotis Potiomkinas` | Battleship Potemkin | 1 |
| `Šokis` | The Dance | 1 |
| `Šokis prie Moleno malūno` | Bal du moulin de la Galette | 1 |
| `Šventasis pavasaris` | The Rite of Spring | 2 |
| `Šventosios Terezos ekstazė` | The Ecstasy of Saint Teresa | 1 |
| `Žemiškųjų malonumų sodas` | The Garden of Earthly Delights | 1 |
| `Žiemos kelionė` | Winterreise | 1 |
| `Žuvėdra` | The Seagull | 1 |

### 1.2 Structural edits (beyond a string swap)

| id | field | before | after | why |
|---|---|---|---|---|
| `menas-038` | prompt | `Kas parašė „Mėnulio sonatą“?` | `Kas parašė „Moonlight Sonata“?` | quoted title was in the accusative; the uninflected title lets the sentence carry the case |
| `menas-182` | prompt | `Kas parašė garsųjį „Kankaną“?` | `Kas parašė garsųjį kankaną „Infernal Galop“?` | accusative quote; the Lithuanian dance word now carries the case and the original title follows in quotes |
| `menas-185` | prompt | `Kas parašė „Brandenburgo koncertus“?` | `Kas parašė „Brandenburg Concertos“?` | inflected quote form |
| `menas-186` | prompt | `Kas parašė „Goldbergo variacijas“?` | `Kas parašė „Goldberg Variations“?` | inflected quote form |
| `menas-219` | prompt | `Kas parašė „Vengriškąją rapsodiją“?` | `Kas parašė „Hungarian Rhapsody“?` | inflected quote form |
| `menas-467` | prompt | `Kazimieras Malevičius savo „Juodąjį kvadratą“ pirmą kartą eksponavo…` | `Kazimieras Malevičius savo paveikslą „Black Square“ pirmą kartą eksponavo…` | accusative quote; the noun `paveikslą` carries the case |
| `menas-600` | prompt | `Šekspyro „Hamleto“ pabaigoje Fortinbrasas atvyksta iš ___.` | `Šekspyro tragedijos „Hamlet“ pabaigoje Fortinbrasas atvyksta iš ___.` | genitive quote; `tragedijos` carries the case |
| `menas-326` | prompt | `Kas parašė simfoninę poemą „Don Žuanas“?` | `Kas parašė simfoninę poemą „Don Juan“?` | the source names Richard Strauss; his tone poem is `Don Juan`, while Mozart's opera is `Don Giovanni` (`menas-173`, `menas-592`) |
| `menas-310` | source | `…straipsnis apie „Debesų vartus“` | `…straipsnis apie „Cloud Gate“` | inflected quote form |
| `menas-007` | source | `Van Gogo „Saulėgrąžų“ aprašymas` | `Van Gogo „Sunflowers“ aprašymas` | genitive quote form |
| `menas-309` | source | `…straipsnis apie Bronzinį raitelį` | `…straipsnis apie „The Bronze Horseman“` | unquoted title left in the source |
| `menas-499` | source | `Britannicos skulptūros aprašas: Diskobolas` | `Britannicos skulptūros aprašas: „Discobolus“` | the only unquoted title left in the pack |
| `menas-514` | prompt + `answers` | `Paveikslas „Mona Liza“ dar vadinamas „La ___“.` / `Džokonda` | `Paveikslas „Mona Lisa“ dar vadinamas „La ___“.` / `Gioconda` | fibbage blank sits inside the Italian title `La Gioconda`; the blank stays, the answer is now the missing original word |
| `menas-582` | prompt + `answers` | `…vadinasi „Įspūdis. ___“.` / `Saulėtekis` | `…vadinasi „Impression, ___“.` / `Sunrise` | blank inside the original title |
| `menas-594` | prompt + `answers` | `…vadinama „Iš ___ pasaulio“.` / `Naujojo` | `…vadinama „From the ___ World“.` / `New` | blank inside the original title |

### 1.3 Left alone on purpose (`menas.json`)

- **Not titles:** instruments, art forms, occupations, dances and art movements quoted as
  article names: `Akvarelė`, `Architektūra`, `Arfa`, `Bosinė gitara`, `Choreografas`,
  `Kompozitorius`, `Mušamieji instrumentai`, `Opera`, `Pianinas`, `Polka`, `Pučiamieji
  instrumentai`, `Samba`, `Scenografas`, `Skulptorius`, `Skulptūra`, `Styginiai instrumentai`,
  `Tango`, `Tapyba`, `Tūba`, `Flamenkas`, `Dada`, `De Stijl`, `Fauvism`, `Impressionism`,
  `Surrealism`; the brand `Campbell`; the spoken word `tylus` in `menas-457`.
- **Person names:** `Bertolt Brecht`, `Frans Hals`, `Frederikas Šopenas`, `Georges Seurat`,
  `Henri Matisse`, `Johann Sebastian Bach`, `Kazimir Malevich`, `Karavadžas`, `Liudvigas van
  Bethovenas`, `Mikalojus Konstantinas Čiurlionis`, `Paul Cézanne`, `Pieter Bruegel the Elder`,
  `Ričardas Štrausas`, `Wolfgang Amadeus Mozart`, `Édouard Manet` (all in `source.text`), and
  the Lithuanian forms in prompts and choices (`Vincentas van Gogas`, `Leonardas da Vinčis`,
  `Pablas Pikaso`, `Ogiustas Rodenas` ...).
- **Places, buildings and museums:** `Ermitažas`, `Prado muziejus`, `Uficių galerija`,
  `Siksto koplyčia`, `Vestminsterio abatija`, `Santa Maria delle Grazie`, `Sagrada Família`,
  `Pantheon, Rome`, `Doge’s Palace`, `Leaning Tower of Pisa`, `Krioklys` (Frank Lloyd Wright's
  Fallingwater — architecture is outside the D047 list of works, and the museum/palace names
  stay Lithuanian; see section 3.7).
- **Lithuanian works:** `Birutė` (Mikas Petrauskas, `menas-282`), `Pilėnai` (Vytautas Klova,
  `menas-548`), `Tautiška giesmė` (`menas-488`), `Žalgirio mūšis` (`menas-281`, see section 3.2).
- **Already original-language strings:** `Aida`, `Las Meninas`, `M`, `Metropolis`, `Norma`,
  `Requiem`, `The Raft of the Medusa`, `The Seagull`.
- **Blank templates:** `La ___`, `Impression, ___`, `From the ___ World`.

## 2. `data/questions/kultura.json`

600 questions (360 `multiple_choice`, 120 `true_false`, 120 `fibbage`).
**243 questions changed, 357 untouched.** Same field rules and structure guarantees as above.
The 12 quoted-title fibbage questions `kultura-577..588` are inside the changed set; the
remaining 231 changed questions carry unquoted titles that were put into `„…“`.

### 2.1 Mapping (unquoted/quoted surface -> original title -> questions touched)

155 distinct surfaces -> 140 distinct titles (on top of the manual entries of section 2.2).

| Lithuanian surface | Original title | Questions |
|---|---|---|
| `Alchemikas` | The Alchemist | 1 |
| `Alisa stebuklų šalyje` | Alice's Adventures in Wonderland | 1 |
| `Amerikos gotika` | American Gothic | 1 |
| `Ana Karenina` | Anna Karenina | 1 |
| `Apie pelę ir žmones` | Of Mice and Men | 1 |
| `Aplink pasaulį per aštuoniasdešimt dienų` | Around the World in Eighty Days | 1 |
| `Aristotelis su Homėro biustu` | Aristotle with a Bust of Homer | 1 |
| `Atėnų mokykla` | The School of Athens | 4 |
| `Avinjono merginos` | Les Demoiselles d'Avignon | 1 |
| `Aštuoni su puse` | 8½ | 1 |
| `Babelio bokštas` | The Tower of Babel | 1 |
| `Baltoji iltis` | White Fang | 1 |
| `Batuotas katinas` | Puss in Boots | 1 |
| `Bolero` | Boléro | 1 |
| `Brandenburgo koncertai` | Brandenburg Concertos | 1 |
| `Brandenburgo koncertus` | Brandenburg Concertos | 2 |
| `Bremeno muzikantai` | Town Musicians of Bremen | 1 |
| `Broliai Karamazovai` | The Brothers Karamazov | 1 |
| `Bučinys` | The Kiss | 2 |
| `Dekameronas` | The Decameron | 3 |
| `Dekamerono` | The Decameron | 1 |
| `Dekameroną` | The Decameron | 1 |
| `Delfto vaizdas` | View of Delft | 1 |
| `Didysis Gatsby` | The Great Gatsby | 1 |
| `Dieviškoji komedija` | Divine Comedy | 4 |
| `Dieviškojoje komedijoje` | Divine Comedy | 1 |
| `Dieviškosios komedijos` | Divine Comedy | 1 |
| `Dieviškąją komediją` | Divine Comedy | 3 |
| `Don Karlas` | Don Carlo | 1 |
| `Don Kichotas` | Don Quixote | 5 |
| `Don Kichoto` | Don Quixote | 2 |
| `Don Žuanas` | Don Giovanni | 2 |
| `Doriano Grėjaus portretas` | The Picture of Dorian Gray | 1 |
| `Dovydas` | David | 5 |
| `Drakula` | Dracula | 1 |
| `Dvidešimt tūkstančių mylių po vandeniu` | Twenty Thousand Leagues Under the Seas | 1 |
| `Eneida` | Aeneid | 1 |
| `Eugenijus Oneginas` | Eugene Onegin | 1 |
| `Farenheitas 451` | Fahrenheit 451 | 1 |
| `Faustas` | Faust | 1 |
| `Faustą` | Faust | 2 |
| `Figaro vedybos` | The Marriage of Figaro | 2 |
| `Frankenšteinas` | Frankenstein | 1 |
| `Gento altorių` | Ghent Altarpiece | 1 |
| `Gerai temperuotas klavyras` | The Well-Tempered Clavier | 1 |
| `Gernika` | Guernica | 3 |
| `Grafas Montekristas` | The Count of Monte Cristo | 1 |
| `Gulbės ežeras` | Swan Lake | 3 |
| `Guliverio kelionės` | Gulliver's Travels | 2 |
| `Hamletas` | Hamlet | 3 |
| `Hamletą` | Hamlet | 1 |
| `Hobitas` | The Hobbit | 2 |
| `Iliada` | Iliad | 3 |
| `Iliadoje` | Iliad | 2 |
| `Iliadą` | Iliad | 1 |
| `Impresija, saulėtekis` | Impression, Sunrise | 3 |
| `Iš Naujojo pasaulio` | From the New World | 2 |
| `Juodasis kvadratas` | Black Square | 1 |
| `Kalnas Sent Viktorija` | Mont Sainte-Victoire | 1 |
| `Kalėdų giesmė` | A Christmas Carol | 1 |
| `Karalius Lyras` | King Lear | 1 |
| `Karas ir taika` | War and Peace | 2 |
| `Karmen` | Carmen | 8 |
| `Kelionė į Žemės centrą` | Journey to the Center of the Earth | 1 |
| `Keturi metų laikai` | The Four Seasons | 3 |
| `Klyksmas` | The Scream | 3 |
| `Krikštatėvis` | The Godfather | 1 |
| `Laiko mašina` | The Time Machine | 1 |
| `Laisvė vedanti liaudį` | Liberty Leading the People | 2 |
| `Laokoonas ir jo sūnūs` | Laocoön and His Sons | 1 |
| `Lobių sala` | Treasure Island | 1 |
| `Lėlės namas` | A Doll's House | 1 |
| `Madam Baterflai` | Madama Butterfly | 2 |
| `Mažąją naktinę muziką` | Eine kleine Nachtmusik | 1 |
| `Mažąjį princą` | The Little Prince | 2 |
| `Meistras ir Margarita` | The Master and Margarita | 1 |
| `Melancholija` | Melencolia I | 1 |
| `Meninos` | Las Meninas | 2 |
| `Mergaitė su auskaru` | Girl with a Pearl Earring | 1 |
| `Mergaitė su perlo auskaru` | Girl with a Pearl Earring | 2 |
| `Mesijas` | Messiah | 1 |
| `Metamorfozė` | The Metamorphosis | 1 |
| `Mobi Dikas` | Moby-Dick | 1 |
| `Mona Liza` | Mona Lisa | 5 |
| `Mona Lizą` | Mona Lisa | 1 |
| `Mąstytojas` | The Thinker | 3 |
| `Mėnulio sonatą` | Moonlight Sonata | 2 |
| `Mūsų miestelis` | Our Town | 1 |
| `Naktinis sargyba` | The Night Watch | 3 |
| `Naktinė kavinė` | The Night Café | 2 |
| `Nibelungo žiedas` | Der Ring des Nibelungen | 2 |
| `Nuoga Maja` | The Nude Maja | 1 |
| `Nusikaltimas ir bausmė` | Crime and Punishment | 1 |
| `Odisėja` | Odyssey | 4 |
| `Odisėjoje` | Odyssey | 2 |
| `Odė džiaugsmui` | Ode to Joy | 1 |
| `Oliveris Tvistas` | Oliver Twist | 1 |
| `Orfėjas ir Euridikė` | Orfeo ed Euridice | 1 |
| `Paryžiaus katedra` | The Hunchback of Notre-Dame | 1 |
| `Pasaulio sutvėrimas` | The Creation | 1 |
| `Paskutinis teismas` | The Last Judgment | 1 |
| `Paskutinė vakarienė` | The Last Supper | 2 |
| `Paskutinę vakarienę` | The Last Supper | 1 |
| `Pavasaris` | Primavera | 2 |
| `Pepė Ilgakojinė` | Pippi Longstocking | 1 |
| `Per Gintas` | Peer Gynt | 1 |
| `Petras ir vilkas` | Peter and the Wolf | 1 |
| `Petruška` | Petrushka | 1 |
| `Pieno nešėja` | The Milkmaid | 3 |
| `Pieta` | Pietà | 3 |
| `Pilietis Keinas` | Citizen Kane | 1 |
| `Pinokis` | Pinocchio | 1 |
| `Piteris Penas` | Peter Pan | 1 |
| `Prarastasis rojus` | Paradise Lost | 1 |
| `Psicho` | Psycho | 1 |
| `Puikus naujas pasaulis` | Brave New World | 1 |
| `Pusryčiai ant žolės` | Le Déjeuner sur l'herbe | 3 |
| `Raudona ir juoda` | The Red and the Black | 1 |
| `Raudoni vynuogynai` | The Red Vineyard | 1 |
| `Revizorius` | The Government Inspector | 1 |
| `Rigoletas` | Rigoletto | 5 |
| `Robinsonas Kruzas` | Robinson Crusoe | 1 |
| `Romeo ir Džiuljeta` | Romeo and Juliet | 4 |
| `Rugių laukuose` | The Catcher in the Rye | 1 |
| `Saulėgrąžos` | Sunflowers | 3 |
| `Senis ir jūra` | The Old Man and the Sea | 1 |
| `Sevilijos kirpėjas` | The Barber of Seville | 1 |
| `Siksto Madona` | Sistine Madonna | 2 |
| `Sniego karalienė` | The Snow Queen | 2 |
| `Spragtukas` | The Nutcracker | 2 |
| `Tartufas` | Tartuffe | 1 |
| `Tirpstantys laikrodžiai` | The Persistence of Memory | 2 |
| `Tomo Sojerio nuotykiai` | The Adventures of Tom Sawyer | 1 |
| `Traviata` | La traviata | 5 |
| `Trys muškietininkai` | The Three Musketeers | 1 |
| `Tėvas Gorijo` | Le Père Goriot | 1 |
| `Ulisas` | Ulysses | 1 |
| `Undinėlė` | The Little Mermaid | 1 |
| `Urbino Venera` | Venus of Urbino | 1 |
| `Užburtoji fleita` | The Magic Flute | 1 |
| `Vakarų fronte nieko naujo` | All Quiet on the Western Front | 1 |
| `Valstiečių vestuvės` | The Peasant Wedding | 1 |
| `Vandens lelijos` | Water Lilies | 1 |
| `Vargdieniai` | Les Misérables | 1 |
| `Veneros gimimas` | The Birth of Venus | 3 |
| `Vyšnių sodas` | The Cherry Orchard | 1 |
| `Šimtas metų vienatvės` | One Hundred Years of Solitude | 1 |
| `Šokis` | The Dance | 1 |
| `Šventasis pavasaris` | The Rite of Spring | 1 |
| `Šventojo Mato pašaukimas` | The Calling of Saint Matthew | 1 |
| `Žemiškųjų malonumų sodas` | The Garden of Earthly Delights | 1 |
| `Žerminalis` | Germinal | 1 |
| `Žuvėdra` | The Seagull | 1 |
| `Žvaigždėta naktis` | The Starry Night | 3 |
| `Žvėrių karnavalas` | Le Carnaval des animaux | 1 |

### 2.2 Structural edits and manual entries

| id | field | before | after | why |
|---|---|---|---|---|
| `kultura-108` | `choices` | `Laisvės statula` / `Kristus Atpirkėjas` / `Mąstytojas` / `Dovydas` | `Laisvės statula` / `Kristus Atpirkėjas` / `The Thinker` / `David` | the two statues by Rodin and Michelangelo are sculpture titles, the other two are landmark names and stay Lithuanian |
| `kultura-117` | prompt | `Kas parašė knygų seriją Narnija?` | `Kas parašė knygų seriją „The Chronicles of Narnia“?` | Narnia is the place; the series is `The Chronicles of Narnia` |
| `kultura-244` | `choices` + `answers` | `Žmogaus komedija` / `Dieviškoji komedija` / `Pasaulio komedija` / `Komikų komedija` | `The Human Comedy` / `The Divine Comedy` / `The World Comedy` / `The Comedy of Comedies` | the whole choice list was Lithuanian renderings; keeping the pattern avoids giving the answer away (see section 3.8) |
| `kultura-417`, `kultura-456`, `kultura-576` | prompt | unchanged | unchanged | the sentence is about the character (`Don Kichotas kovojo su vėjo malūnais.`, `Hamletas yra Škotijos princas.`, `Servanteso Don Kichoto palydovas`) — only `source.text` carries the title |
| `kultura-419`, `kultura-420` | prompt | unchanged | unchanged | `Piteris Penas gyvena Niekuršalyje.`, `Hobito Bilbo Bebinsko nuotykiai…` are characters; only `source.text` names the book |
| `kultura-421` | prompt + source | `Narnijos kronikose liūtas Aslanas…` ; `…Luiso Narnijos kronikos` | `Knygose „The Chronicles of Narnia“ liūtas Aslanas…` ; `…Luiso „The Chronicles of Narnia“` | title was inflected (locative, genitive) |
| `kultura-422` | prompt | unchanged | unchanged | `Romeo ir Džiuljeta gyvena Mantujoje.` is about the two characters; the source gets the title `„Romeo and Juliet“` |
| `kultura-502` | source | `Pablo Picasso, Gernika` | `Pablo Picasso, „Guernica“` | source list title |
| `kultura-556` | prompt | `Bachas sukūrė ___ Brandenburgo koncertus.` | `Bachas sukūrė ___ koncertus „Brandenburg Concertos“.` | the numeral answer `šešis` stays valid; the Lithuanian noun keeps the agreement and the quoted title follows |
| `kultura-557` | `answers` | `Odė džiaugsmui` | `Ode to Joy` | the fibbage blank is a title |
| `kultura-561` | prompt | `Operos Karmen veikėja Karmen dirba ___ fabrike.` | `Operos „Carmen“ veikėja Karmen dirba ___ fabrike.` | first is the opera, second is the character (kept Lithuanian) |
| `kultura-570` | prompt + `answers` | `…paremtas romanu Dama su ___.` / `kamelijomis` | `…paremtas romanu „La Dame aux ___“.` / `camélias` | the blank sits inside the French title, so it moves into the original title |
| `kultura-572` | prompt | `Homėro Iliadoje aprašomas ___ karas.` | `Homėro „Iliad“ aprašomas ___ karas.` | unquoted locative title -> quoted, inflected form dropped |
| `kultura-574` | prompt | `Dantės Dieviškojoje komedijoje autorius…` | `Dantės poemoje „Divine Comedy“ autorius…` | locative title; `poemoje` carries the case |
| `kultura-577` | prompt + source | `Dantės „Dieviškosios komedijos“ antroji dalis…` / `Dantė Aligjeris, Dieviškoji komedija` | `Dantės poemos „Divine Comedy“ antroji dalis…` / `Dantė Aligjeris, „Divine Comedy“` | quoted title was in the genitive |
| `kultura-578` … `kultura-582`, `kultura-584`, `kultura-586` … `kultura-588` | prompt + source | quoted or unquoted Lithuanian title | quoted original title (`„Don Quixote“`, `„Faust“`, `„Odyssey“`, `„Carmen“`, `„Eine kleine Nachtmusik“`, `„The School of Athens“`, `„Guernica“`, `„The Persistence of Memory“`) | same swap; sources now quote the title |
| `kultura-580`, `kultura-581` | prompt | `Homėro „Iliadoje“ didvyrio Achilo…`, `Homėro „Odisėjoje“ Odisėjas…` | `Homėro poemoje „Iliad“ didvyrio Achilo…`, `Homėro poemoje „Odyssey“ Odisėjas…` | locative quote forms |
| `kultura-583` | prompt + `answers` + source | `„Nibelungo žiedas“` / `Dievų žūtis` / `Richardas Vagneris, Nibelungo žiedas` | `„Der Ring des Nibelungen“` / `Götterdämmerung` / `Richardas Vagneris, „Der Ring des Nibelungen“` | the answer is the last part of the cycle, itself a translated title |
| `kultura-585` | prompt + `answers` + source | `„Rigoletas“` … `„___“` / `Karalius linksminasi` / `Džiuzepė Verdis, Rigoletas; Viktoras Hugo, Karalius linksminasi` | `„Rigoletto“` … `„___“` / `Le roi s'amuse` / `Džiuzepė Verdis, „Rigoletto“; Viktoras Hugo, „Le roi s'amuse“` | the blank is Hugo's play title |
| `kultura-465` | source | `Dvoržako Naujojo pasaulio simfonija, 1893 m.` | `Dvoržako „From the New World“ simfonija, 1893 m.` | title in the source |

### 2.3 Left alone on purpose (`kultura.json`)

- **Lithuanian works:** `Metai`, `Anykščių šilelis`, `Balta drobulė`, `Rex`, `Altorių
  šešėlyje`, `Mindaugas`, `Mažvydas`, `Kliudžiau`, `Baltaragio malūnas`, `Dievų miškas`,
  `Liūdna pasaka`, `Marti`, `Kukučio baladės`, `Ragana ir lietus`, `Silva Rerum`,
  `Tarp pilkų debesų`, `Pragiedruliai`, `Šarūnas`, `Skirgaila`, `Sename dvare`,
  `Brisiaus galas`, `Ad Astra`, `Kuprelis`, `Vilniaus pokeris`, `Pavasario balsai`,
  `Lietuva brangi`, `Tūla`, `Herkus Mantas`, `Milžino paunksmė`, `Eglė žalčių karalienė`,
  `Dainos` (Liudvikas Rėza), `Katekizmas`, `Miške` (Čiurlionis), `Tautiška giesmė`,
  `Birutė`, `Pilėnai`, `Aušra`, `Varpas`, `Pasaulio medis`.
- **Person and character names in running text:** `Don Kichotas` / `Don Kichoto`
  (`kultura-417`, `kultura-576`), `Hamletas` (`kultura-456`), `Romeo ir Džiuljeta`
  (`kultura-422`), `Guliveris` (`kultura-418`), `Piteris Penas` (`kultura-419`),
  `Hobitas` / `Bilbas Bebinskas` (`kultura-420`), `Miumiukai` (`kultura-209`),
  `Šerlokas Holmsas` (`kultura-248`), `Hario Poterio knygos` (`kultura-057`, `kultura-394`),
  `Karmen` the character (`kultura-561`), `Odisėjas` (`kultura-423`, `kultura-573`,
  `kultura-581`), `Salomėja Nėris` (`kultura-043`, `kultura-053`, `kultura-315`),
  `Kristijonas Donelaitis` and every other author name.
- **Places, buildings, landmarks and museums:** `Luvras`, `Ermitažas`, `Prado muziejus`,
  `Uficiai`, `Rijksmuziejus`, `Mauritshuis`, `Orsė muziejus`, `Pompidu centras`,
  `Britų muziejus`, `Vatikano muziejai`, `Siksto koplyčia`, `Šventojo Petro bazilika`,
  `Šartro katedra`, `Reimso katedra`, `Notr Damo katedra`, `Santa Marija del Fjorė`,
  `Vasilijaus Palaimintojo katedra`, `Noišvanšteino pilis`, `Brandenburgo vartai`,
  `Eifelio bokštas`, `Pizos bokštas`, `Koliziejus`, `Partenonas`, `Tadž Mahalas`,
  `Angkor Vatas`, `Alhambra`, `Pompėja`, `Machu Pikču`, `Petra`, `Gizos piramidės`,
  `Kristus Atpirkėjas`, `Laisvės statula`, `Stounhendžas`, `Sagrada Familia`,
  `Paryžiaus Panteonas`, `Tauerio tiltas`, `Vestminsterio abatija`, `Gugenheimo muziejus`,
  `La Scala opera`, `Aušros vartai`, `Vilniaus katedra`, `Kauno pilis`, `Trakų pilis`,
  `Gedimino pilis`, `Kryžių kalnas`, `Šventosios Onos bažnyčia`, `Pažaislio vienuolynas`.
- **Already original-language strings:** `Aida` (`kultura-229`, `kultura-466`, `kultura-565`),
  `Turandot` (`kultura-321`, `kultura-567`), `Carmina Burana` (`kultura-186`), `Rex`
  (`kultura-010`), `Silva Rerum` (`kultura-152`), `Ad Astra` (`kultura-251`), `Requiem`
  (`kultura-476`), `La Scala` (`kultura-350`), `Don Carlo` and `Orfeo ed Euridice` in
  `source.text` (`kultura-345`, `kultura-348`).
- **Blank templates:** `___` (`kultura-585`), `La Dame aux ___` (`kultura-570`).

## 3. Judgment calls a reviewer should check

1. **Subtitle convention** (see the top of this section): the English reference form where it
   is the common name (`The Scream`, `The Night Watch`, `The Starry Night`,
   `The Persistence of Memory`, `Impression, Sunrise`, `Liberty Leading the People`,
   `Reply of the Zaporozhian Cossacks`, `Morning in a Pine Forest`), the original-language
   form where the work is known by it (`Le Déjeuner sur l'herbe`, `Bal du moulin de la
   Galette`, `Symphonie fantastique`, `Má vlast`, `Boléro`, `La mer`, `Winterreise`,
   `Daphnis et Chloé`, `Der Ring des Nibelungen`, `Die Walküre`, `Orfeo ed Euridice`,
   `Pietà`, `Melencolia I`, `Eine kleine Nachtmusik`, `Le Carnaval des animaux`). Note that
   `Pietūs ant žolės` / `Pusryčiai ant žolės` therefore became `Le Déjeuner sur l'herbe`
   (French), while the delegator's two examples `Impression, Sunrise` and
   `Liberty Leading the People` stay English; both follow the same rule.
2. **`Rytas pušyne` -> `Morning in a Pine Forest`** (`menas-241`). The task listed
   `Rytas pušyne` among the Lithuanian works, but the pack itself attributes the painting to
   Ivan Shishkin (choices) and the Tretyakov Gallery (source) and the title is a literal
   translation of the Russian `Утро в сосновом лесу`. Treated like the Repin case the task
   names: foreign title -> original language. Revert if the delegator wants it Lithuanian.
3. **`Žalgirio mūšis` stays Lithuanian** (`menas-281`, Jan Matejko). It was named in the task
   as a Lithuanian work and the title is the Lithuanian name of the battle, so it was left
   alone, unlike `Rytas pušyne` (section 3.2). Flagged as the one remaining inconsistency.
4. **`Balžakas` -> `Balzac`** (Rodin's sculpture, `menas-154`) and **`Bronzinis raitelis` ->
   `The Bronze Horseman`** (`menas-309`), **`Mažoji undinėlė` -> `The Little Mermaid`**
   (`menas-227`): named sculptures by a named artist count as works of art.
5. **`Krioklys` stays Lithuanian** (`menas-294`, Frank Lloyd Wright's Fallingwater): a house,
   i.e. architecture, which is not in the D047 list of works; `Debesų vartai` -> `Cloud Gate`
   (`menas-310`) is a sculpture and did change. A reviewer may want both the same way.
6. **`Kankaną` -> `Infernal Galop`** (`menas-182`): the can-can from Offenbach's
   `Orpheus in the Underworld`, which the pack's source already names.
7. **`Don Žuanas` split:** Mozart's opera -> `Don Giovanni` (`menas-173`, `menas-592`,
   `kultura-299`, `kultura-560`), Richard Strauss's tone poem -> `Don Juan` (`menas-326`).
   **`Salomėja` -> `Salome`** (Strauss, `menas-312`, `kultura-322`) while the poet
   `Salomėja Nėris` stays untouched.
8. **`kultura-244`** choices: Balzac's cycle is `La Comédie humaine`; because the other three
   choices were made-up Lithuanian renderings, all four were put into matching English forms
   (`The Human Comedy` / `The Divine Comedy` / `The World Comedy` / `The Comedy of Comedies`)
   so the answer does not stand out. The correct answer is `The Human Comedy`, the usual
   English name of the cycle.
9. **`kultura-108`**: mixed by design — `Laisvės statula` and `Kristus Atpirkėjas` are landmark
   names (Lithuanian), `The Thinker` and `David` are sculpture titles (original).
10. **Same painting, different Lithuanian renderings:** `Išlikimo atmintis` (`menas-194`,
    `menas-581`) and `Tirpstantys laikrodžiai` (`kultura-169`, `kultura-588`) both ->
    `The Persistence of Memory`; `Naktinė žvaigždė` (`menas`) and `Žvaigždėta naktis`
    (`kultura`) -> `The Starry Night`; `Mergina su perlo auskaru` (`menas`) and
    `Mergaitė su perlo auskaru` / `Mergaitė su auskaru` (`kultura`) ->
    `Girl with a Pearl Earring`; `Amerikoniškoji gotika` and `Amerikos gotika` ->
    `American Gothic`; `Don Žuanas`; `Peras Gyntas` and `Per Gintas` -> `Peer Gynt`;
    `Pietūs ant žolės` and `Pusryčiai ant žolės` -> `Le Déjeuner sur l'herbe`.
11. **Not touched, worth a separate pass:** the pre-existing typo in `menas-154`
    `source.text` (`Rodenо` with a Cyrillic `о`) and the odd word order in `menas-155`
    (`San Pietro in Vincoli bažnyčios Roma kolekcija`). Both are outside the title rule.

## 4. Self-check scan (both packs)

Distinct quoted strings (`„…“`) after the edit: **206 in `menas.json`** (was 214) and
**144 in `kultura.json`** (was 13). Every one of them is one of:

- an original-language work title (the tables in sections 1.1 and 2.1, plus the structural
  edits of 1.2 and 2.2);
- a Lithuanian work kept on purpose (`Birutė`, `Pilėnai`, `Tautiška giesmė`,
  `Žalgirio mūšis`);
- a non-title kept on purpose (instruments, art forms, occupations, dances, art movements,
  person names, museums, churches, palaces, `Campbell`, `tylus`);
- a blank template (`La ___`, `Impression, ___`, `From the ___ World`, `La Dame aux ___`,
  `___`).

No translated or inflected Lithuanian work title stays quoted, and no unquoted translated work
title remains in either pack (checked with a stem scan of every mapped surface over `prompt`,
`choices`, `answers` and `source.text`; the only remaining hits are Lithuanian works, character
names and unrelated Lithuanian words).

Word count (R5 ceiling ~25 words): longest `menas` prompt 15 words (was 16), longest `kultura`
prompt 13 words (unchanged).

## 5. Checks run

- `npm run validate:questions` -> exit 0, all 10 packs valid.
- `npm run questions:check -- data/questions/menas.json data/questions/kultura.json` ->
  `menas.json: valid (600 questions, 1 categories)`, `kultura.json: valid (600 questions,
  1 categories)`, exit 0.
- Structure diff against the pre-edit files: no key reordering, no changed `id`/`category`/
  `difficulty`/`type`, no changed array lengths, `answers[0]` still in `choices` for every
  choice question, every fibbage prompt still contains `___`.

---

# R7: Proper-names map, phase 3 — `istorija.json` (S30-proper-names-fix)

Rule applied: **D047 (revised)**, same convention as phase 1 and phase 2. This pass is the
must-fix item 1 of `docs/reviews/S29-proper-names-content.md`: the first S30 scan reported
"no changes needed" for the three phase-3 packs, but the reviewer found translated foreign
work titles in `istorija.json` that the scan heuristic missed (it looked only for quoted
strings and for work keywords with a *non-Lithuanian* title, so Lithuanian-rendered titles
such as `Iliadą`, `Odisėją`, `Hamletą`, `Monos Lizos`, `Davidas`, `Kunigaikštis` slipped
through).

Scope of this pass: only the ids named in the review. `lietuva.json` and `sportas.json`
stay untouched. Hand edit, no LLM call, no budget used against D043: **$0.00**.

## 1. `data/questions/istorija.json`

600 questions (360 `multiple_choice`, 120 `true_false`, 120 `fibbage`).
**10 questions changed, 590 untouched.** Fields edited: `prompt`, `choices`, `answers`,
`source.text`. Every `id`, `category`, `difficulty`, `type`, `choices` length, `answers[0]`
membership, fibbage `___`, `source` wording, key order and file formatting are unchanged.

### 1.1 Mapping (Lithuanian surface -> original title -> id, field)

| Lithuanian surface | Original title | id | field |
|---|---|---|---|
| `Odisėja` | Odyssey | `istorija-008` | `choices` + `answers` (kept first in `choices`) |
| `Iliada` | Iliad | `istorija-008` | `choices` |
| `Eneida` | Aeneid | `istorija-008` | `choices` (distractor, foreign work too) |
| `Metamorfozės` | Metamorphoses | `istorija-008` | `choices` (distractor, foreign work too) |
| `Iliadą`, `Odisėją` | Iliad, Odyssey | `istorija-073` | `prompt` |
| `Hamletą` | Hamlet | `istorija-088` | `prompt` |
| `Monos Lizos portretą` | Mona Lisa | `istorija-089` | `prompt` |
| `Monos Lizą` | Mona Lisa | `istorija-089` | `source.text` |
| `Davidas` | David | `istorija-090` | `prompt` |
| `„Kunigaikštis“` | The Prince | `istorija-302` | `prompt` |
| `Iliada` | Iliad | `istorija-499` | `answers` + `source.text` |
| `„Istorija“` | Histories | `istorija-290`, `istorija-291` | `source.text` |
| `„Aleksandro biografija“` | Life of Alexander | `istorija-292` | `source.text` |

13 distinct Lithuanian surfaces -> 10 distinct original titles (`Odyssey`, `Iliad`, `Aeneid`,
`Metamorphoses`, `Hamlet`, `Mona Lisa`, `David`, `The Prince`, `Histories`,
`Life of Alexander`).

### 1.2 Structural edits (beyond a string swap)

| id | field | before | after | why |
|---|---|---|---|---|
| `istorija-073` | `prompt` | `Kas parašė Iliadą ir Odisėją?` | `Kas parašė „Iliad“ ir „Odyssey“?` | the two titles were unquoted and in the accusative; both are now quoted and uninflected |
| `istorija-089` | `prompt` | `Kas nutapė Monos Lizos portretą?` | `Kas nutapė paveikslą „Mona Lisa“?` | the title was unquoted and in the genitive; the noun `paveikslą` now carries the case |
| `istorija-089` | `source.text` | `Luvro muziejaus informacija apie Monos Lizą` | `Luvro muziejaus informacija apie „Mona Lisa“` | genitive title in the source; matches the prompt |
| `istorija-090` | `prompt` | `Kas sukūrė skulptūrą Davidas?` | `Kas sukūrė skulptūrą „David“?` | the title was unquoted and inflected; the noun `skulptūrą` carries the case |
| `istorija-302` | `prompt` | `Kas parašė veikalą „Kunigaikštis“?` | `Kas parašė veikalą „The Prince“?` | quoted Lithuanian rendering of Machiavelli's treatise |
| `istorija-499` | `answers` + `source.text` | `Iliada` ; `Homero poema Iliada` | `Iliad` ; `Homero poema „Iliad“` | fibbage answer was the Lithuanian title; the prompt and its `___` are unchanged |

`istorija-008` `prompt` (`Kaip vadinasi Homero poema apie Odisėjo klajones?`) is unchanged:
`Odisėjas` is the hero's name and stays Lithuanian; only the four work titles in `choices`
and `answers` were swapped.

### 1.3 Left alone on purpose (`istorija.json`)

- **Person and character names:** `Odisėjas` (`istorija-104` choices and answers,
  `istorija-008` prompt), `Homeras`, `Viljamas Šekspyras`, `Leonardas da Vinčis`,
  `Mikelandželas`, `Rodenas`, `Nikolo Makiavelis`, `Davidas Ben Gurionas`.
- **Lithuanian works and publications:** `Aušra`, `Varpas`, `Pavasario balsai`, `Birutė`
  (`istorija-539`), `Martyno Mažvydo katekizmas`.
- **Encyclopedia article names and historical terms in `source.text` and `choices`:**
  `Gernika` (the town), `Lietuvos Taryba`, `Tautų Sąjunga`, `Kalavijuočių ordinas`,
  `Prūsijos hercogystė`, `Krymo karas`, `Paryžiaus taika`, `Sedano mūšis`, `Saulės mūšis`,
  `Vytautas`, `Barbarosa`, `Vienos kongresas`, `Trišalė sąjunga`, `Molotovo ir Ribentropo
  paktas`, `Pirmasis pasaulinis karas`, `Šiaurės Vokietijos konfederacija`, `Belgija`,
  `Graikija`, `Nyderlandai`, `Klaipėdos sukilimas`.
- **Deliberately left for a later pass (review nice-to-haves, outside this fix):**
  `istorija-509` `Biblija` / `Gutenbergo Biblija` (nice-to-have 11, open question whether
  D047 covers the Bible's usual Lithuanian name) and the `istorija-539` `Birutė` authorship
  mismatch (nice-to-have 12, a factual question, not a title-rule defect).

## 2. Judgment calls a reviewer should check

1. **English-reference convention (same as phase 2, section 3.1).** Each title uses the form
   it carries in English-language reference works (English Wikipedia article title), because
   that is the convention the S28 and S29 maps already apply: `Odyssey`, `Iliad`, `Aeneid`,
   `Metamorphoses`, `Hamlet`, `Mona Lisa`, `David`, `The Prince`, `Histories`,
   `Life of Alexander`.
2. **`istorija-302` `„The Prince“` rather than `Il Principe`.** The review offered both; the
   English-reference form was chosen to match `Hamlet` / `Mona Lisa` / `David` in the same
   pass and the `The Thinker` / `The Scream` forms in phase 2.
3. **`istorija-290`/`291` `„Histories“` rather than `Historiai`.** Task-suggested English
   Wikipedia title; the Greek transliteration was the alternative.
4. **`istorija-292` `„Life of Alexander“` kept quoted.** The review called this borderline
   (quoted English title vs. dropping the quotes for a descriptive citation); the quoted form
   was picked so the whole pass reads uniformly and the source still names the work.
5. **`istorija-008` distractors `Aeneid` and `Metamorphoses` were changed too.** They are
   foreign works as well; `kultura.json` already uses `Aeneid`, `Iliad` and `Odyssey`.
   `Odyssey` stays first in `choices` so `answers[0]` remains in `choices`.

## 3. Self-check scan

Distinct quoted strings (`„…“`) in `istorija.json` after the edit: **35** (was 30). Each one
is either one of the 10 original titles above, a Lithuanian work or publication
(`Aušra`, `Varpas`, `Pavasario balsai`, `Birutė`, `Martyno Mažvydo katekizmas`), or a
non-title kept on purpose (person names, place names, encyclopedia article names, historical
terms, the `Gernika` town article). No translated or inflected Lithuanian work title remains
quoted or unquoted in the pack; `lietuva.json` and `sportas.json` were not edited.

Word count (R5 ceiling ~25 words): the longest prompt in the pack is 17 words
(`istorija-481`, untouched); the longest prompt edited here is 5 words (`istorija-073`,
`istorija-089`, `istorija-302`).

## 4. Checks run

- `npm run validate:questions` -> exit 0, all 10 packs valid.
- `npm run questions:check -- data/questions/istorija.json` -> `valid (600 questions,
  1 categories)`, exit 0.
- Byte-level check of the edit: only the 16 expected lines changed (line numbers in the
  pre-edit file: 148, 149, 150, 151, 154, 1381, 1666, 1685, 1696, 1704, 5515, 5534, 5553,
  5732, 9140, 9143); no key reordering, no changed `id`/`category`/`difficulty`/`type`, no
  changed array lengths, `answers[0]` still in `choices` for every choice question, the
  fibbage `___` in `istorija-499` intact, line endings LF and the trailing newline kept.

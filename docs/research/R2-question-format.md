# R2: Question storage format

**Answer:** plain JSON, one file per pack, one question object shared by every mode. `answers` is always
an array: classic takes `answers[0]` and shows `choices`; fibbage-style takes every entry as truth. [I]

**Example** (`data/questions/lt-basics.json`), proposed shape [I]
```json
{ "schemaVersion": 1, "pack": "lt-basics", "categories": { "geografija": "Geografija" },
  "questions": [
    { "id": "geografija-001", "category": "geografija", "difficulty": "easy", "type": "multiple_choice",
      "prompt": "Kuri yra Lietuvos sostinė?", "answers": ["Vilnius"],
      "choices": ["Vilnius", "Kaunas", "Klaipėda", "Šiauliai"],
      "media": { "image": "data/media/images/geografija-001.webp", "alt": "Panorama" },
      "source": { "text": "…", "url": "https://…", "license": "CC BY-SA 4.0" } } ] }
```
`id` slug unique in pack; `category` is a key of the file's `categories` map, which holds each Lithuanian
label once; `difficulty` `easy|medium|hard`; `type` `multiple_choice|true_false|fibbage|image|audio`;
`prompt` Lithuanian with `___` for the fibbage blank (titles of works stay in their original language inside the Lithuanian sentence; foreign person and character names keep their traditional Lithuanian form, foreign place and country names stay Lithuanian, D047); `answers` non-empty array; `choices` for choice types only; `media` optional (`image`/`audio` path + `alt`) on any type; `source` attribution, required for images (D013). New category or pack = data only; new `type` or `difficulty` value = schema edit.

**One file, both modes [I]:** classic loads `multiple_choice|true_false|image|audio`, shows `choices`,
scores `answers[0]`; fibbage loads `type: "fibbage"`, collects lies on phones, accepts any entry of `answers`
as truth (typos and variants share the array). Same file, same loader; the prompt drops one word [secondary, jackbox.wiki].

**File layout:**
```
data/questions/<pack>.json            one file per pack, many categories per pack
schemas/question-pack.v1.schema.json  JSON Schema, draft 2020-12
data/media/images/<question-id>.webp  data/media/audio/<question-id>.ogg
```
**Validation:** ajv 8.21.0 (MIT, ~1.05 MB unpacked, 4 runtime deps) with ajv-cli 5.0.0 (MIT, ~148 kB
unpacked, last registry publish 2021-03) [E registry.npmjs.org]. A hand-written TypeScript validator needs
no dependency and no schema file, but is bespoke code other tools cannot read; ajv-cli is one devDependency
and exits 1 on invalid data [E ajv.js.org/packages/ajv-cli.html]. Slice check: `npm run validate:questions`
→ `ajv validate --spec=draft2020 -s schemas/question-pack.v1.schema.json -d "data/questions/*.json" --all-errors` (script added with the skeleton; no `package.json` exists yet).

**Versioning:** each pack carries an integer `schemaVersion` the schema constrains: additive optional
fields keep v1, a breaking change ships `question-pack.v2.schema.json` and the server rejects unknown
versions. Schemas declare a dialect at the root with `"$schema": "https://json-schema.org/draft/2020-12/schema"` [E json-schema.org].

**Sources:** [E] https://json-schema.org/understanding-json-schema/reference/schema · https://registry.npmjs.org/ajv/latest · https://registry.npmjs.org/ajv-cli/latest · https://ajv.js.org/packages/ajv-cli.html · https://github.com/ajv-validator/ajv (MIT LICENSE) · [secondary] https://jackbox.wiki/wiki/Fibbage

## Recommendation
Store questions as JSON, one file per pack, with a shared `answers` array, slug category keys and a
versioned draft 2020-12 JSON Schema. Validate packs with ajv-cli behind `npm run validate:questions`;
skip a hand-written validator. Revisit only if ajv-cli breaks on current Node.

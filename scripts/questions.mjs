#!/usr/bin/env node
// Dev-time question authoring CLI (S11). Never imported by the game server: the game never
// calls the internet (D002); this tool only runs from a terminal on the host machine.
//
//   npm run questions:check -- <path>
//   npm run questions:ai -- --pack <pack> --category <slug> --count <n> [options]

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(here, '..');
export const questionsDir = path.join(projectRoot, 'data', 'questions');
export const schemaPath = path.join(projectRoot, 'schemas', 'question-pack.v1.schema.json');

export const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
export const DEFAULT_MODEL = 'deepseek/deepseek-v4.1-flash-1214';

/** Question types that show `choices` and score `answers[0]`. */
const CHOICE_TYPES = ['multiple_choice', 'true_false'];

// ---------------------------------------------------------------------------
// Schema validation (ajv, draft 2020-12 — the same schema as `validate:questions`)
// ---------------------------------------------------------------------------

let cachedPackValidator = null;
let cachedQuestionValidator = null;

function createAjv() {
  return new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
}

function packValidator(schema) {
  if (schema) return createAjv().compile(schema);
  if (!cachedPackValidator) {
    cachedPackValidator = createAjv().compile(JSON.parse(readFileSync(schemaPath, 'utf8')));
  }
  return cachedPackValidator;
}

function questionValidator() {
  if (!cachedQuestionValidator) {
    const source = JSON.parse(readFileSync(schemaPath, 'utf8'));
    // Root keywords (`type`, `required`, `additionalProperties`) describe the pack object, not
    // a question, so only the `$defs` block is reused behind a root `$ref`.
    const standalone = {
      $schema: source.$schema,
      $id: source.$id,
      $defs: source.$defs,
      $ref: '#/$defs/question',
    };
    cachedQuestionValidator = createAjv().compile(standalone);
  }
  return cachedQuestionValidator;
}

function unescapePointer(segment) {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~');
}

/** `/questions/3/answers/0` -> `questions[3].answers[0]`. */
export function formatFieldPath(instancePath) {
  if (!instancePath) return '';
  return instancePath
    .split('/')
    .slice(1)
    .map((raw, index) => {
      const segment = unescapePointer(raw);
      if (/^\d+$/.test(segment)) return `[${segment}]`;
      return index === 0 ? segment : `.${segment}`;
    })
    .join('');
}

function describeAjvError(error) {
  let field = formatFieldPath(error.instancePath);
  if (error.keyword === 'required') {
    const missing = error.params?.missingProperty;
    field = field ? `${field}.${missing}` : String(missing);
    return `${field}: is required`;
  }
  if (error.keyword === 'additionalProperties') {
    const extra = error.params?.additionalProperty;
    return `${field ? `${field}.` : ''}${extra}: is not allowed by the schema`;
  }
  if (!field) field = '(root)';
  return `${field}: ${error.message}`;
}

// ---------------------------------------------------------------------------
// Cross-field rules (B002): what JSON Schema cannot express
// ---------------------------------------------------------------------------

/**
 * Cross-field rules for one question. `categories` is the pack's category map, or null when
 * the question is validated outside a pack.
 * @returns {string[]} problem lines starting with the offending field path.
 */
export function questionCrossFieldProblems(question, categories = null, index = null) {
  const prefix = index === null ? '' : `questions[${index}]`;
  const at = (suffix) => (prefix ? `${prefix}.${suffix}` : suffix);
  const problems = [];

  if (!question || typeof question !== 'object' || Array.isArray(question)) {
    return [`${prefix || '(root)'}: must be an object`];
  }

  if (
    categories &&
    typeof question.category === 'string' &&
    !Object.hasOwn(categories, question.category)
  ) {
    problems.push(
      `${at('category')}: "${question.category}" is not a key of the pack categories map`,
    );
  }

  if (question.type === 'fibbage') {
    if (typeof question.prompt === 'string' && !question.prompt.includes('___')) {
      problems.push(`${at('prompt')}: fibbage prompt must contain "___"`);
    }
    if ('choices' in question) {
      problems.push(`${at('choices')}: fibbage questions must not have choices`);
    }
  }

  if (CHOICE_TYPES.includes(question.type)) {
    const answer = Array.isArray(question.answers) ? question.answers[0] : undefined;
    const choices = Array.isArray(question.choices) ? question.choices : [];
    if (answer !== undefined && !choices.includes(answer)) {
      problems.push(`${at('answers[0]')}: "${answer}" is not one of the choices`);
    }
  }

  if (question.type === 'image') {
    const image = question.media?.image;
    if (typeof image !== 'string' || image.length === 0) {
      problems.push(`${at('media.image')}: image questions need media.image`);
    }
    if (!question.source || typeof question.source !== 'object') {
      problems.push(`${at('source')}: image questions need a source`);
    }
  }

  return problems;
}

/**
 * Validate one question against the schema plus the cross-field rules.
 * @returns {string[]} problem lines; empty when the question is valid.
 */
export function validateQuestion(question, categories = null, index = null) {
  const validate = questionValidator();
  const problems = [];
  if (!validate(question)) {
    for (const error of validate.errors ?? []) {
      const field = describeAjvError(error);
      problems.push(index === null ? field : `questions[${index}].${field}`);
    }
    // The cross-field rules assume the shape is roughly right; still report them so the
    // author sees everything in one run. Guarded below against non-object questions.
    if (question && typeof question === 'object' && !Array.isArray(question)) {
      problems.push(...questionCrossFieldProblems(question, categories, index));
    }
    return uniqueByField(problems);
  }
  problems.push(...questionCrossFieldProblems(question, categories, index));
  return uniqueByField(problems);
}

/** Keep the first message per field path, so a schema error and a cross-field rule do not double up. */
function uniqueByField(problems) {
  const seen = new Set();
  const unique = [];
  for (const problem of problems) {
    const field = problem.split(': ')[0];
    if (seen.has(field)) continue;
    seen.add(field);
    unique.push(problem);
  }
  return unique;
}

/**
 * Full pack validation: JSON Schema plus the cross-field rules B002 asks for.
 * @returns {{ ok: boolean, problems: string[] }}
 */
export function validatePack(pack, schema = undefined) {
  const problems = [];

  if (!pack || typeof pack !== 'object' || Array.isArray(pack)) {
    return { ok: false, problems: ['(root): pack must be a JSON object'] };
  }

  const validate = packValidator(schema);
  if (!validate(pack)) {
    for (const error of validate.errors ?? []) problems.push(describeAjvError(error));
  }

  const questions = Array.isArray(pack.questions) ? pack.questions : [];
  const categories =
    pack.categories && typeof pack.categories === 'object' && !Array.isArray(pack.categories)
      ? pack.categories
      : null;

  const seenIds = new Map();
  questions.forEach((question, index) => {
    if (question && typeof question === 'object' && !Array.isArray(question)) {
      if (typeof question.id === 'string') {
        if (seenIds.has(question.id)) {
          problems.push(
            `questions[${index}].id: duplicate id "${question.id}" (already used by questions[${seenIds.get(question.id)}])`,
          );
        } else {
          seenIds.set(question.id, index);
        }
      }
    }
    problems.push(...questionCrossFieldProblems(question, categories, index));
  });

  const unique = uniqueByField(problems);
  return { ok: unique.length === 0, problems: unique };
}

// ---------------------------------------------------------------------------
// Prompt building
// ---------------------------------------------------------------------------

/** R5 section 4 tone rules, verbatim intent, used in every generation prompt. */
export const TONE_RULES = [
  'Questions are read aloud on a TV: one sentence, about 25 words at most.',
  'No abbreviations and no symbols; spell numbers out where the spoken form is unambiguous.',
  'No "kuris iš šių" lists; ask the question directly.',
  'Imperative to a single player (2nd person singular, e.g. "Įvesk", "Pasirink"), never the formal "Jūs".',
  'No walls of exclamation marks; at most one at the end and usually none.',
  'UI verbs use the infinitive (Pridėti, Atsakyti, Pradėti žaidimą).',
  'Fibbage questions carry the blank as ___ in the prompt; the answer is one word or a short phrase.',
  'Bluff copy teases the lie, never the player.',
  'All question and answer text is Lithuanian with correct diacritics (ą č ę ė į š ų ū ž).',
];

/**
 * Build the system and user messages for one generation request.
 * The system prompt carries the JSON Schema, the ids already in the pack and the R5 tone rules.
 */
export function buildPrompt({
  schema,
  existingIds = [],
  existingPrompts = [],
  category,
  categoryLabel = null,
  count,
  type = null,
  difficulty = null,
  pack = null,
}) {
  const schemaText = JSON.stringify(schema, null, 2);
  const ids = existingIds.length > 0 ? existingIds.join(', ') : '(none yet)';
  const wanted = `Exactly ${count} question${count === 1 ? '' : 's'}`;

  const system = [
    'You write Lithuanian quiz questions for Kvizeris, a local-network party quiz game.',
    'Reply with a JSON array of question objects and nothing else (no prose, no markdown).',
    '',
    'The pack must satisfy this JSON Schema (draft 2020-12). Each object in the array is one',
    'entry of the "questions" array, so it must match the "#/$defs/question" definition:',
    schemaText,
    '',
    'Rules that the schema cannot express, which the validator also enforces:',
    '- category must be a key of the pack categories map; use the category given below.',
    '- id must be unique in the pack and a slug: lowercase latin letters, digits and dashes.',
    '- For multiple_choice and true_false, answers[0] must be exactly one of the strings in choices.',
    '- fibbage: prompt contains ___ exactly once, answers holds the accepted truth words, no choices.',
    '- true_false: choices are ["Tiesa", "Netiesa"] and answers[0] is one of them.',
    '- image: media.image is an absolute https URL and source.text is filled in; never invent a picture.',
    '- source.text is required on every question and names where the fact comes from.',
    '',
    'Ids already used in this pack — never reuse one:',
    ids,
    '',
    'Existing prompts — never repeat the same question:',
    existingPrompts.length > 0 ? existingPrompts.map((prompt) => `- ${prompt}`).join('\n') : '(none yet)',
    '',
    'Lithuanian tone and style rules (R5 section 4):',
    ...TONE_RULES.map((rule) => `- ${rule}`),
    '',
    'Answers and choices stay short, in Lithuanian, and factually correct.',
  ].join('\n');

  const request = [
    `${wanted} in Lithuanian for the category "${category}"${categoryLabel ? ` (label: "${categoryLabel}")` : ''}${pack ? ` in pack "${pack}"` : ''}.`,
    type ? `Type: ${type}.` : 'Type: multiple_choice unless the category suggests otherwise.',
    difficulty ? `Difficulty: ${difficulty}.` : 'Difficulty: easy or medium.',
    'Return only the JSON array.',
  ].join(' ');

  return { system, user: request };
}

// ---------------------------------------------------------------------------
// Response parsing
// ---------------------------------------------------------------------------

/**
 * Parse the model reply into an array of candidate questions. Accepts a fenced ```json block
 * or bare JSON, and an object wrapper with a `questions` array.
 * @returns {unknown[]}
 */
export function parseResponse(text) {
  if (typeof text !== 'string') throw new Error('model reply is not text');
  const trimmed = text.trim();
  if (!trimmed) throw new Error('model reply is empty');

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : trimmed).trim();

  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch (error) {
    const start = body.indexOf('[');
    const end = body.lastIndexOf(']');
    if (start >= 0 && end > start) {
      try {
        parsed = JSON.parse(body.slice(start, end + 1));
      } catch {
        throw new Error(`model reply is not valid JSON: ${error.message}`);
      }
    } else {
      throw new Error(`model reply is not valid JSON: ${error.message}`);
    }
  }

  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.questions)) {
    return parsed.questions;
  }
  throw new Error('model reply must be a JSON array of questions');
}

// ---------------------------------------------------------------------------
// Dedupe and merge
// ---------------------------------------------------------------------------

function normalisePrompt(prompt) {
  return typeof prompt === 'string' ? prompt.trim().toLowerCase() : '';
}

/**
 * Keep only valid, non-duplicate candidates.
 * @returns {{ kept: object[], dropped: Array<{ index: number, id: string | null, reason: string }> }}
 */
export function filterAndDedupe(candidates, { existingIds = [], existingPrompts = [], categories = null } = {}) {
  const seenIds = new Set(existingIds);
  const seenPrompts = new Set(existingPrompts.map(normalisePrompt).filter(Boolean));
  const kept = [];
  const dropped = [];

  candidates.forEach((candidate, index) => {
    const id = candidate && typeof candidate === 'object' && typeof candidate.id === 'string'
      ? candidate.id
      : null;
    const drop = (reason) => dropped.push({ index, id, reason });

    const problems = validateQuestion(candidate, categories);
    if (problems.length > 0) {
      drop(problems.join('; '));
      return;
    }

    if (seenIds.has(candidate.id)) {
      drop(`duplicate id "${candidate.id}"`);
      return;
    }

    const prompt = normalisePrompt(candidate.prompt);
    if (seenPrompts.has(prompt)) {
      drop(`prompt duplicates an existing question: "${candidate.prompt}"`);
      return;
    }

    seenIds.add(candidate.id);
    seenPrompts.add(prompt);
    kept.push(candidate);
  });

  return { kept, dropped };
}

/** Lithuanian label derived from a slug: `geografija` -> `Geografija`, `liet-uva` -> `Liet uva`. */
export function deriveLabel(slug) {
  const spaced = String(slug).replace(/-/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Append questions to a pack (or create the pack when it is missing). Returns a new object. */
export function mergePack(existingPack, { slug, category, label, questions }) {
  const categoryLabel = label || deriveLabel(category);
  const pack =
    existingPack && typeof existingPack === 'object'
      ? structuredClone(existingPack)
      : { schemaVersion: 1, pack: slug, categories: {}, questions: [] };

  if (!pack.schemaVersion) pack.schemaVersion = 1;
  if (!pack.pack) pack.pack = slug;
  if (!pack.categories || typeof pack.categories !== 'object' || Array.isArray(pack.categories)) {
    pack.categories = {};
  }
  if (!Array.isArray(pack.questions)) pack.questions = [];

  if (!Object.hasOwn(pack.categories, category)) pack.categories[category] = categoryLabel;
  pack.questions.push(...structuredClone(questions));
  return pack;
}

// ---------------------------------------------------------------------------
// .env loading (simple parser, no dependency)
// ---------------------------------------------------------------------------

/** Parse a dotenv file body into a plain object. */
export function parseEnvFile(text) {
  const env = {};
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const withoutExport = line.startsWith('export ') ? line.slice('export '.length) : line;
    const separator = withoutExport.indexOf('=');
    if (separator <= 0) continue;
    const key = withoutExport.slice(0, separator).trim();
    let value = withoutExport.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    if (key) env[key] = value;
  }
  return env;
}

/** Read `<projectRoot>/.env` when present; existing environment variables win. */
export function loadEnvFile(filePath = path.join(projectRoot, '.env')) {
  if (!existsSync(filePath)) return {};
  const parsed = parseEnvFile(readFileSync(filePath, 'utf8'));
  for (const [key, value] of Object.entries(parsed)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return parsed;
}

/** Resolve the LLM configuration from the environment. */
export function resolveLlmConfig(env = process.env) {
  return {
    apiKey: env.LLM_API_KEY || env.OPENROUTER_API_KEY || '',
    baseUrl: (env.LLM_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ''),
    model: env.LLM_MODEL || DEFAULT_MODEL,
  };
}

// ---------------------------------------------------------------------------
// Generation: one chat-completions request, validated and appended
// ---------------------------------------------------------------------------

/** Same pattern as the schema's `#/$defs/slug`; checked before any request is sent. */
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function assertSlug(value, flag) {
  if (typeof value === 'string' && SLUG_PATTERN.test(value)) return;
  const text = String(value);
  const hint = text.toLowerCase().endsWith('.json') ? ' (drop the .json extension)' : '';
  const example = flag === '--pack' ? 'lt-basics' : 'geografija';
  throw new Error(`${flag} must be a slug such as ${example}, got "${text}"${hint}`);
}

/** True when `resolvedPath` stays inside `data/questions/`. */
function isInsideQuestionsDir(resolvedPath) {
  const relative = path.relative(questionsDir, resolvedPath);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/**
 * Ask the model for questions, keep the valid ones and append them to the pack file.
 * `fetchImpl` is injected so tests never touch the network.
 * @returns {Promise<{ kept: number, dropped: Array<{ index: number, id: string | null, reason: string }>, packPath: string }>}
 */
export async function generateAndAppend({
  packSlug,
  category,
  categoryLabel = null,
  count,
  type = null,
  difficulty = null,
  packPath: targetPath = null,
  schema = null,
  apiKey,
  baseUrl = DEFAULT_BASE_URL,
  model = DEFAULT_MODEL,
  fetchImpl = globalThis.fetch,
}) {
  if (!apiKey) throw new Error('missing API key: set LLM_API_KEY (or OPENROUTER_API_KEY)');
  if (typeof fetchImpl !== 'function') throw new Error('fetch is not available (Node 20+ required)');

  // Both checks run before the request, so a typo costs no API call and no file write.
  assertSlug(packSlug, '--pack');
  assertSlug(category, '--category');

  const resolvedPath = targetPath ?? path.join(questionsDir, `${packSlug}.json`);
  if (!targetPath && !isInsideQuestionsDir(resolvedPath)) {
    throw new Error(`refusing to write outside data/questions/: ${resolvedPath}`);
  }

  const packSchema = schema ?? JSON.parse(readFileSync(schemaPath, 'utf8'));

  const existingPack = existsSync(resolvedPath)
    ? JSON.parse(readFileSync(resolvedPath, 'utf8'))
    : null;

  const existingQuestions = Array.isArray(existingPack?.questions) ? existingPack.questions : [];
  const existingIds = existingQuestions
    .map((question) => question?.id)
    .filter((id) => typeof id === 'string');
  const existingPrompts = existingQuestions
    .map((question) => question?.prompt)
    .filter((prompt) => typeof prompt === 'string');

  const { system, user } = buildPrompt({
    schema: packSchema,
    existingIds,
    existingPrompts,
    category,
    categoryLabel,
    count,
    type,
    difficulty,
    pack: packSlug,
  });

  const response = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });

  if (!response.ok) {
    const detail = typeof response.text === 'function' ? await response.text().catch(() => '') : '';
    throw new Error(`chat API returned HTTP ${response.status} ${response.statusText ?? ''}${detail ? `: ${detail.slice(0, 500)}` : ''}`.trim());
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    throw new Error('chat API reply has no choices[0].message.content');
  }

  const candidates = parseResponse(content);
  const knownCategories = existingPack?.categories && typeof existingPack.categories === 'object'
    ? { ...existingPack.categories, [category]: categoryLabel || deriveLabel(category) }
    : { [category]: categoryLabel || deriveLabel(category) };

  const { kept, dropped } = filterAndDedupe(candidates, {
    existingIds,
    existingPrompts,
    categories: knownCategories,
  });

  if (kept.length > 0) {
    const merged = mergePack(existingPack, {
      slug: packSlug,
      category,
      label: categoryLabel,
      questions: kept,
    });
    const check = validatePack(merged, packSchema);
    if (!check.ok) {
      throw new Error(`merged pack is invalid: ${check.problems.join('; ')}`);
    }
    mkdirSync(path.dirname(resolvedPath), { recursive: true });
    writeFileSync(resolvedPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  }

  return { kept: kept.length, dropped, packPath: resolvedPath };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

export const USAGE = `Kvizeris question authoring CLI

Usage:
  npm run questions:check -- <path>
      Validate one question pack with ajv (draft 2020-12, the same schema as
      validate:questions) plus the cross-field rules. Exits 0 when the pack is
      valid, 1 with the offending field paths otherwise.

  npm run questions:ai -- --pack <pack> --category <slug> --count <n> [options]
      Ask an OpenAI-compatible chat API for new questions, validate them and
      append the kept ones to data/questions/<pack>.json.

Options for questions:ai:
  --pack <pack>          Pack file name without .json (data/questions/<pack>.json)
  --category <slug>      Category slug the questions must use
  --count <n>            How many questions to request
  --type <type>          multiple_choice | true_false | fibbage | image | audio (optional)
  --difficulty <level>   easy | medium | hard (optional)
  --label <label>        Lithuanian label for the category when the pack is created
                         or the category is new (optional, derived from the slug)
  --help                 Print this usage and exit 0

Environment (.env in the project root is read when present):
  LLM_API_KEY            API key (OPENROUTER_API_KEY is also accepted)
  LLM_BASE_URL           Chat API base URL, default ${DEFAULT_BASE_URL}
  LLM_MODEL              Model name, default ${DEFAULT_MODEL}`;

/** Parse `--flag value` / `--flag=value` pairs plus bare positionals. */
export function parseArgs(argv) {
  const flags = {};
  const positionals = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }
    const equal = arg.indexOf('=');
    if (equal > 0) {
      flags[arg.slice(2, equal)] = arg.slice(equal + 1);
      continue;
    }
    const name = arg.slice(2);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) {
      flags[name] = true;
      continue;
    }
    flags[name] = next;
    index += 1;
  }
  return { flags, positionals };
}

function runCheck(argv) {
  const { positionals } = parseArgs(argv);
  if (positionals.length === 0) {
    console.error('questions:check needs a pack path.\n');
    console.error(USAGE);
    return 1;
  }

  let status = 0;
  for (const target of positionals) {
    const filePath = path.resolve(process.cwd(), target);
    let pack;
    try {
      pack = JSON.parse(readFileSync(filePath, 'utf8'));
    } catch (error) {
      console.error(`${target}: cannot read pack: ${error.message}`);
      status = 1;
      continue;
    }

    const { ok, problems } = validatePack(pack);
    if (ok) {
      const questions = Array.isArray(pack.questions) ? pack.questions.length : 0;
      const categories = pack.categories && typeof pack.categories === 'object'
        ? Object.keys(pack.categories).length
        : 0;
      console.log(`${target}: valid (${questions} questions, ${categories} categories)`);
    } else {
      console.error(`${target}: invalid`);
      for (const problem of problems) console.error(`  ${problem}`);
      status = 1;
    }
  }
  return status;
}

async function runAi(argv) {
  const { flags } = parseArgs(argv);
  if (flags.help || flags.h) {
    console.log(USAGE);
    return 0;
  }

  // A bare `--pack`/`--category`/`--count` parses to `true`; treat it as missing so it can
  // never fall through as the literal slug "true" or as `Number(true) === 1`.
  const missing = ['pack', 'category', 'count'].filter(
    (name) => typeof flags[name] !== 'string' || flags[name] === '',
  );
  if (missing.length > 0) {
    console.error(`questions:ai needs a value for: ${missing.map((name) => `--${name}`).join(', ')}\n`);
    console.error(USAGE);
    return 1;
  }

  const count = Number(flags.count);
  if (!Number.isInteger(count) || count < 1) {
    console.error(`--count must be a positive integer, got "${flags.count}"`);
    return 1;
  }

  loadEnvFile();
  const { apiKey, baseUrl, model } = resolveLlmConfig();
  if (!apiKey) {
    console.error('questions:ai needs an API key: set LLM_API_KEY (or OPENROUTER_API_KEY) in the environment or in .env');
    return 1;
  }

  try {
    const result = await generateAndAppend({
      packSlug: String(flags.pack),
      category: String(flags.category),
      categoryLabel: typeof flags.label === 'string' ? flags.label : null,
      count,
      type: typeof flags.type === 'string' ? flags.type : null,
      difficulty: typeof flags.difficulty === 'string' ? flags.difficulty : null,
      apiKey,
      baseUrl,
      model,
    });

    console.log(`kept ${result.kept}, dropped ${result.dropped.length} -> ${path.relative(projectRoot, result.packPath)}`);
    for (const item of result.dropped) {
      console.log(`  dropped #${item.index + 1}${item.id ? ` (${item.id})` : ''}: ${item.reason}`);
    }
    return 0;
  } catch (error) {
    console.error(`questions:ai failed: ${error.message}`);
    return 1;
  }
}

async function main(argv) {
  const [command, ...rest] = argv;
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    console.log(USAGE);
    return command ? 0 : 1;
  }
  if (command === 'check') return runCheck(rest);
  if (command === 'ai') return runAi(rest);
  console.error(`unknown command "${command}"\n`);
  console.error(USAGE);
  return 1;
}

const invokedDirectly =
  process.argv[1] !== undefined && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}

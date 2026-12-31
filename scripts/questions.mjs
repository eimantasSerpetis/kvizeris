#!/usr/bin/env node
// Dev-time question authoring CLI (S11). Never imported by the game server: the game never
// calls the internet (D002); this tool only runs from a terminal on the host machine.
//
//   npm run questions:check -- <path>
//   npm run questions:ai -- --pack <pack> --category <slug> --count <n> [options]
//   npm run questions:image -- --pack <pack> --category <slug> --count <n> [options]

import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(here, '..');
export const questionsDir = path.join(projectRoot, 'data', 'questions');
export const schemaPath = path.join(projectRoot, 'schemas', 'question-pack.v1.schema.json');
export const logsDir = path.join(projectRoot, 'logs');
export const defaultLogPath = path.join(logsDir, 'questions-ai.jsonl');

export const DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
export const DEFAULT_MODEL = 'deepseek/deepseek-v4.1-flash-1214';

/** Question types that show `choices` and score `answers[0]`. */
const CHOICE_TYPES = ['multiple_choice', 'true_false'];
/** Same enums as the pack schema; checked before any request is sent (B025). */
const QUESTION_TYPES = ['multiple_choice', 'true_false', 'fibbage', 'image', 'audio'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];
/** Upper bound for `--count` (B025). */
const MAX_QUESTION_COUNT = 50;
/** Chat request timeout in milliseconds (B024). */
const REQUEST_TIMEOUT_MS = 120_000;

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
  const schemaProblems = [];
  if (!validate(question)) {
    for (const error of validate.errors ?? []) {
      const field = describeAjvError(error);
      schemaProblems.push(index === null ? field : `questions[${index}].${field}`);
    }
  }
  // B020: the readable cross-field lines go first, so `uniqueByField` keeps them over the
  // raw ajv message on the same path. Non-object questions are guarded inside the helper.
  const crossFieldProblems = questionCrossFieldProblems(question, categories, index);
  return uniqueByField([...crossFieldProblems, ...schemaProblems]);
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
  if (!pack || typeof pack !== 'object' || Array.isArray(pack)) {
    return { ok: false, problems: ['(root): pack must be a JSON object'] };
  }

  const schemaProblems = [];
  const validate = packValidator(schema);
  if (!validate(pack)) {
    for (const error of validate.errors ?? []) schemaProblems.push(describeAjvError(error));
  }

  const questions = Array.isArray(pack.questions) ? pack.questions : [];
  const categories =
    pack.categories && typeof pack.categories === 'object' && !Array.isArray(pack.categories)
      ? pack.categories
      : null;

  const crossFieldProblems = [];
  const seenIds = new Map();
  questions.forEach((question, index) => {
    if (question && typeof question === 'object' && !Array.isArray(question)) {
      if (typeof question.id === 'string') {
        if (seenIds.has(question.id)) {
          crossFieldProblems.push(
            `questions[${index}].id: duplicate id "${question.id}" (already used by questions[${seenIds.get(question.id)}])`,
          );
        } else {
          seenIds.set(question.id, index);
        }
      }
    }
    crossFieldProblems.push(...questionCrossFieldProblems(question, categories, index));
  });

  // B020: cross-field lines come first so they win over raw ajv messages on the same path.
  const unique = uniqueByField([...crossFieldProblems, ...schemaProblems]);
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
  'Titles of works (film, song, album, book, game, painting, sculpture) stay in their original language inside the Lithuanian sentence and are never translated into Lithuanian (D047).',
  'Foreign person and character names keep their traditional Lithuanian form (Džeimsas Kameronas, Haris Poteris); foreign place and country names stay Lithuanian (Vokietija, Lenkija); Lithuanian names stay Lithuanian.',
  'A foreign work title stays uninflected in Lithuanian quotes („…“) and the sentence around it carries the case; foreign person, character and place names in their Lithuanian form take ordinary Lithuanian case endings.',
  'Correct example: "Kas režisavo filmą „Titanic“?" (the original title is kept).',
  'Wrong example: "Kas režisavo filmą „Titanikas“?" (the title is translated; keep „Titanic“).',
];

/** S23 / D044 fibbage tone block; added to the generation prompt only for fibbage requests. */
const FIBBAGE_TONE = [
  'The blank is a surprising, concrete, verifiable fact: an odd number, a strange custom, a counter-intuitive detail, an absurd historical footnote.',
  'Never a dictionary word or an obvious next word (bad example: "Arklio jauniklis vadinamas ___").',
  'Give enough context for a plausible lie, but never hand over the answer: do not name the country, the person or the giveaway clue next to the blank.',
  'Aim for the reaction "no way — really?", not "obviously".',
  'Wording is dry, conversational and a little mischievous.',
  'Adult and NSFW humour is welcome and a notch bolder than mild where it stays tasteful: sexual innuendo and double entendres, awkward bodily facts, drunken debauchery, bizarre bedroom customs and historical smut — the kind of line that makes a party table gasp and laugh, not cringe.',
  'Hard limits: no explicit or pornographic description, no sexual content involving minors, no slurs, no harassment or mocking of players or groups, nothing encouraging illegal or dangerous acts, no medical or financial misinformation, no current politics.',
  'Tease the situation, never a nationality, gender or religion.',
  'The truth stays a real, checkable fact; answers holds 1-3 short accepted answers in correct Lithuanian case, plus natural variant spellings or numbers where relevant.',
  'The prompt contains exactly one ___ and no choices, stays one sentence, about 25 Lithuanian words at most, and uses no abbreviations.',
  'Bluff copy teases the lie, never the player.',
];

/** Compact S23 / D044 fibbage tone block for the single-question image prompt. */
const FIBBAGE_IMAGE_TONE = [
  'The blank is a surprising, concrete, verifiable fact: an odd number, a strange custom, a counter-intuitive detail, an absurd historical footnote; never a dictionary word or an obvious next word.',
  'Give enough context for a plausible lie, but never hand over the answer: do not name the country, the person or the giveaway clue next to the blank; aim for "no way — really?", not "obviously".',
  'Use the picture for the odd detail, not as a signpost: do not ask for the name of the landmark or country the photo obviously shows.',
  'Wording is dry, conversational and a little mischievous; adult and NSFW humour is welcome and a notch bolder than mild where it stays tasteful: sexual innuendo and double entendres, awkward bodily facts, drunken debauchery, bizarre bedroom customs and historical smut — party-table gasp-and-laugh, not cringe.',
  'Hard limits: no explicit or pornographic description, no sexual content involving minors, no slurs, no harassment or mocking of players or groups, nothing encouraging illegal or dangerous acts, no medical or financial misinformation, no current politics; tease the situation, never a nationality, gender or religion.',
  'The truth stays a real, checkable fact; the prompt contains exactly one ___ and no choices, one sentence, about 25 Lithuanian words at most, no abbreviations; answers holds 1-3 short accepted answers in correct Lithuanian case, plus natural variant spellings or numbers where relevant.',
  'Bluff copy teases the lie, never the player.',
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
    'Rules the schema cannot express:',
    '- category must be a key of the pack categories map; use the category given below.',
    '- id must be unique in the pack and a slug: lowercase latin letters, digits and dashes.',
    '- For multiple_choice and true_false, answers[0] must be exactly one of the strings in choices.',
    '- fibbage: prompt contains ___, answers holds the accepted truth words, no choices.',
    '- true_false: choices are ["Tiesa", "Netiesa"] and answers[0] is one of them. The validator does not enforce the two Tiesa/Netiesa strings; always return exactly ["Tiesa", "Netiesa"].',
    '- image: media.image is an absolute https URL and source.text is filled in; never invent a picture.',
    '- Always fill in source.text: it names where the fact comes from (required on image questions).',
    '',
    'Ids already used in this pack — never reuse one:',
    ids,
    '',
    'Existing prompts — never repeat the same question:',
    existingPrompts.length > 0 ? existingPrompts.map((prompt) => `- ${prompt}`).join('\n') : '(none yet)',
    '',
    'Lithuanian tone and style rules (R5 section 4):',
    ...TONE_RULES.map((rule) => `- ${rule}`),
    ...(type === 'fibbage'
      ? ['', 'Fibbage tone and content rules (D044 / S23):', ...FIBBAGE_TONE.map((rule) => `- ${rule}`)]
      : []),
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

/**
 * Lithuanian label derived from a slug: `geografija` -> `Geografija`. Only the first
 * character is capitalised, so pass `--label` for anything but a single-word slug (B029).
 */
export function deriveLabel(slug) {
  const spaced = String(slug).replace(/-/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Write a pack atomically: write `<file>.tmp` first, then rename it into place (B026), so
 * an interrupted run never leaves a half-written JSON pack behind.
 */
export function writePackAtomic(resolvedPath, content) {
  const tmpPath = `${resolvedPath}.tmp`;
  writeFileSync(tmpPath, content, 'utf8');
  try {
    renameSync(tmpPath, resolvedPath);
  } catch (error) {
    // B051: a failed rename must not leave `<file>.tmp` sitting in data/questions/.
    try {
      unlinkSync(tmpPath);
    } catch {
      // The rename failure is the one worth reporting.
    }
    throw error;
  }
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
// Call logging and usage cost
// ---------------------------------------------------------------------------

/** True when the base URL host is OpenRouter, which accepts `usage: { include: true }`. */
export function isOpenRouterBaseUrl(baseUrl) {
  try {
    return new URL(String(baseUrl)).hostname.toLowerCase().includes('openrouter.ai');
  } catch {
    return false;
  }
}

function numericOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Keep the token counts and cost from a provider usage object (OpenRouter or OpenAI-shaped). */
function normaliseUsage(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const usage = {
    prompt_tokens: numericOrNull(raw.prompt_tokens),
    completion_tokens: numericOrNull(raw.completion_tokens),
    total_tokens: numericOrNull(raw.total_tokens),
    cost: numericOrNull(raw.cost),
  };
  const details = raw.cost_details;
  if (details && typeof details === 'object' && !Array.isArray(details)) {
    if (usage.cost === null) usage.cost = numericOrNull(details.total_cost ?? details.total ?? null);
    usage.cost_details = details;
  }
  return usage;
}

function redactSecret(text, secret) {
  if (!secret || typeof text !== 'string') return text;
  return text.split(secret).join('[redacted]');
}

/**
 * Build one JSONL record. Only whitelisted fields are copied, so the API key and the
 * Authorization header can never reach the log file.
 */
export function buildLogRecord({
  timestamp = new Date().toISOString(),
  baseUrl,
  model,
  pack,
  category,
  requested = {},
  durationMs = 0,
  messages = {},
  replyText = null,
  usage = null,
  kept = 0,
  dropped = [],
  drops = undefined,
  packQuestionCount = null,
  error = null,
} = {}) {
  const droppedList = Array.isArray(drops) ? drops : Array.isArray(dropped) ? dropped : [];
  const droppedCount = typeof dropped === 'number' ? dropped : droppedList.length;
  return {
    timestamp,
    baseUrl: baseUrl ?? null,
    model: model ?? null,
    pack: pack ?? null,
    category: category ?? null,
    requested: {
      count: requested?.count ?? null,
      type: requested?.type ?? null,
      difficulty: requested?.difficulty ?? null,
    },
    durationMs,
    messages: {
      system: messages?.system ?? null,
      user: messages?.user ?? null,
    },
    replyText: typeof replyText === 'string' ? replyText : null,
    usage: normaliseUsage(usage),
    kept,
    dropped: droppedCount,
    drops: droppedList.map((item) => ({ index: item.index, reason: item.reason })),
    packQuestionCount: typeof packQuestionCount === 'number' ? packQuestionCount : null,
    error: typeof error === 'string' ? error : null,
  };
}

function formatCost(cost) {
  return `$${cost.toFixed(4)}`;
}

/** `tokens: <in> in / <out> out, cost: $<x.xxxx>` (or `cost: unknown`). */
export function formatUsageSummary(usage) {
  const promptTokens = numericOrNull(usage?.prompt_tokens) ?? 0;
  const completionTokens = numericOrNull(usage?.completion_tokens) ?? 0;
  const cost = numericOrNull(usage?.cost);
  return `tokens: ${promptTokens} in / ${completionTokens} out, cost: ${cost === null ? 'unknown' : formatCost(cost)}`;
}

/** Append one record as a single JSON line, creating the log directory when missing. */
export function appendLog(record, logPath = defaultLogPath) {
  mkdirSync(path.dirname(logPath), { recursive: true });
  appendFileSync(logPath, `${JSON.stringify(record)}\n`, 'utf8');
}

/** Sum `usage.cost` across every line already in the JSONL log; malformed lines are skipped. */
export function readCumulativeCost(logPath = defaultLogPath) {
  if (!existsSync(logPath)) return 0;
  let total = 0;
  for (const rawLine of readFileSync(logPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    try {
      const entry = JSON.parse(line);
      const cost = numericOrNull(entry?.usage?.cost);
      if (cost !== null) total += cost;
    } catch {
      // Skip a malformed line rather than failing the whole CLI run.
    }
  }
  return total;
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

/**
 * The request bounds of one generation call (B025, B049): a `count` inside 1..MAX and a
 * `type`/`difficulty` from the schema enums. Returns the error line, or null when the
 * values are acceptable. `rawCount` lets the CLI quote `--count` exactly as typed.
 */
function requestProblem({ count, rawCount = null, type = null, difficulty = null }) {
  const shownCount = rawCount ?? count;
  if (!Number.isInteger(count) || count < 1) {
    return `--count must be a positive integer, got "${shownCount}"`;
  }
  if (count > MAX_QUESTION_COUNT) {
    return `--count must be at most ${MAX_QUESTION_COUNT}, got "${shownCount}"`;
  }
  if (type !== null && !QUESTION_TYPES.includes(type)) {
    return `--type must be one of: ${QUESTION_TYPES.join(', ')}, got "${type}"`;
  }
  if (difficulty !== null && !DIFFICULTIES.includes(difficulty)) {
    return `--difficulty must be one of: ${DIFFICULTIES.join(', ')}, got "${difficulty}"`;
  }
  return null;
}

/** True when `resolvedPath` stays inside `data/questions/`. */
function isInsideQuestionsDir(resolvedPath) {
  const relative = path.relative(questionsDir, resolvedPath);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/**
 * Ask the model for questions, keep the valid ones and append them to the pack file.
 * `fetchImpl` is injected so tests never touch the network; `logPath` lets tests keep the
 * JSONL call log out of the real `logs/` folder.
 * @returns {Promise<{ kept: number, dropped: Array<{ index: number, id: string | null, reason: string }>, packPath: string, packQuestionCount: number | null, usage: object | null, logRecord: object | null, logPath: string }>}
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
  logPath = null,
}) {
  if (!apiKey) throw new Error('missing API key: set LLM_API_KEY (or OPENROUTER_API_KEY)');
  if (typeof fetchImpl !== 'function') throw new Error('fetch is not available (Node 20+ required)');

  // B049: the same bounds `runAi` checks, so a direct caller cannot bypass them either.
  const problem = requestProblem({ count, type, difficulty });
  if (problem !== null) throw new Error(problem);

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

  const messages = { system, user };
  const logFile = logPath ?? defaultLogPath;
  const requestUrl = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const requestBody = {
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
  };
  if (isOpenRouterBaseUrl(baseUrl)) requestBody.usage = { include: true };

  const startedAt = Date.now();
  let replyText = null;
  let usage = null;
  let kept = [];
  let dropped = [];
  let packQuestionCount = null;
  let logRecord = null;
  let logged = false;

  try {
    const response = await fetchImpl(requestUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
      // B024: a stalled chat connection must not hang the CLI forever.
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const detail = typeof response.text === 'function' ? await response.text().catch(() => '') : '';
      throw new Error(`chat API returned HTTP ${response.status} ${response.statusText ?? ''}${detail ? `: ${detail.slice(0, 500)}` : ''}`.trim());
    }

    const payload = await response.json();
    usage = normaliseUsage(payload?.usage);
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      throw new Error('chat API reply has no choices[0].message.content');
    }
    replyText = content;

    const candidates = parseResponse(content);
    const knownCategories = existingPack?.categories && typeof existingPack.categories === 'object'
      ? { ...existingPack.categories, [category]: categoryLabel || deriveLabel(category) }
      : { [category]: categoryLabel || deriveLabel(category) };

    ({ kept, dropped } = filterAndDedupe(candidates, {
      existingIds,
      existingPrompts,
      categories: knownCategories,
    }));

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
      writePackAtomic(resolvedPath, `${JSON.stringify(merged, null, 2)}\n`);
      packQuestionCount = merged.questions.length;
    }

    logRecord = buildLogRecord({
      baseUrl,
      model,
      pack: packSlug,
      category,
      requested: { count, type, difficulty },
      durationMs: Date.now() - startedAt,
      messages,
      replyText,
      usage,
      kept: kept.length,
      dropped,
      packQuestionCount,
      error: null,
    });
    appendLog(logRecord, logFile);
    logged = true;

    return {
      kept: kept.length,
      dropped,
      packPath: resolvedPath,
      packQuestionCount,
      usage,
      logRecord,
      logPath: logFile,
    };
  } catch (error) {
    if (!logged) {
      try {
        const message = error && typeof error.message === 'string' ? error.message : String(error);
        logRecord = buildLogRecord({
          baseUrl,
          model,
          pack: packSlug,
          category,
          requested: { count, type, difficulty },
          durationMs: Date.now() - startedAt,
          messages,
          replyText,
          usage,
          kept: kept.length,
          dropped,
          packQuestionCount: null,
          error: redactSecret(message, apiKey),
        });
        appendLog(logRecord, logFile);
      } catch {
        // Never mask the original failure with a logging failure.
      }
    }
    if (error && typeof error === 'object') {
      try {
        error.logRecord = logRecord;
      } catch {
        // A frozen error object is fine; runAi then skips the usage summary.
      }
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Image questions from Wikimedia Commons (S21)
// ---------------------------------------------------------------------------

export const COMMONS_API_URL = 'https://commons.wikimedia.org/w/api.php';
/**
 * Commons `generator=search` currently answers `cirrussearch-too-busy-error` for every query, so
 * `--topic` resolves the topic to its Wikipedia page image first, then reads that file's
 * Commons metadata by title; the Commons search stays as the fallback.
 */
export const WIKIPEDIA_API_URL = 'https://en.wikipedia.org/w/api.php';
/** R4: Wikimedia rejects generic agents; always send a descriptive User-Agent. */
export const COMMONS_USER_AGENT = 'KvizerisAuthoringCli/0.1 (dev-time question authoring CLI)';
/** D033: the TV loads a 1280 px wide image on demand; the CLI never downloads bytes. */
export const COMMONS_THUMB_WIDTH = 1280;
/** D043: hard USD cap for one generation run, checked against the cumulative log cost. */
export const DEFAULT_BUDGET_USD = 2.0;

const COMMONS_TIMEOUT_MS = 30_000;
// Live Commons `thumburl` responses now come from the thumbnail host, not upload.wikimedia.org.
const COMMONS_ALLOWED_HOSTS = ['commons.wikimedia.org', 'upload.wikimedia.org', 'thumb.wikimedia.org'];
/** `a, b or c`, for the URL problem messages. */
const ALLOWED_HOST_TEXT = `${COMMONS_ALLOWED_HOSTS.slice(0, -1).join(', ')} or ${COMMONS_ALLOWED_HOSTS.at(-1)}`;
const MAX_RETRY_WAIT_MS = 30_000;
const IMAGE_MODES = ['classic', 'fibbage'];

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function safeCodePoint(code) {
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

function decodeHtmlEntities(text) {
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeCodePoint(Number(dec)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Strip HTML tags and entities from an `extmetadata` value (`Artist` is often a link). */
export function stripHtml(value) {
  if (typeof value !== 'string') return '';
  return decodeHtmlEntities(value.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function extmetadataValue(metadata, key) {
  const raw = metadata?.[key];
  if (typeof raw === 'string') return raw;
  if (raw && typeof raw === 'object' && typeof raw.value === 'string') return raw.value;
  return '';
}

/** True only for an absolute https URL on Wikimedia Commons, its upload host or its thumb host. */
export function isAllowedImageUrl(value) {
  if (typeof value !== 'string' || value.length === 0) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && COMMONS_ALLOWED_HOSTS.includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** The problem line for a URL that is not an allowed https Commons URL. */
function imageUrlProblem(field, value) {
  return `${field}: URL must be https on ${ALLOWED_HOST_TEXT}, got "${value}"`;
}

/**
 * Drop `utm_*` tracking parameters from a URL. Commons appends `utm_source`,
 * `utm_campaign` and `utm_content` to `thumburl`/`descriptionurl`; any other query
 * parameters are kept, and a URL whose only parameters are `utm_*` comes back bare.
 * A value with no tracking parameters, or one that does not parse, is returned unchanged.
 */
export function stripTrackingParams(value) {
  if (typeof value !== 'string' || value.length === 0) return '';
  let url;
  try {
    url = new URL(value);
  } catch {
    return value;
  }
  const tracking = [...url.searchParams.keys()].filter((name) => name.toLowerCase().startsWith('utm_'));
  if (tracking.length === 0) return value;
  for (const name of tracking) url.searchParams.delete(name);
  const query = url.searchParams.toString();
  url.search = query ? `?${query}` : '';
  return url.toString();
}

/**
 * Build the Commons `generator=search` + `imageinfo` URL (R4): bitmap files in namespace 6,
 * `iiprop=url|extmetadata` and a 1280 px `thumburl` via `iiurlwidth`.
 */
export function buildCommonsSearchUrl(query, { limit = 10, width = COMMONS_THUMB_WIDTH } = {}) {
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: '6',
    gsrlimit: String(limit),
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: String(width),
    format: 'json',
    formatversion: '2',
  });
  return `${COMMONS_API_URL}?${params.toString()}`;
}

/**
 * Build the Wikipedia `pageimages` URL for a topic query: the page's lead image name
 * (`pageimage`) plus its 1280 px thumbnail, with the same `formatversion=2` shape as Commons.
 */
export function buildWikipediaPageImageUrl(query, { width = COMMONS_THUMB_WIDTH } = {}) {
  const params = new URLSearchParams({
    action: 'query',
    titles: query,
    prop: 'pageimages',
    piprop: 'thumbnail|name',
    pithumbsize: String(width),
    format: 'json',
    formatversion: '2',
  });
  return `${WIKIPEDIA_API_URL}?${params.toString()}`;
}

/** Build the Commons `imageinfo` URL for one file title (`File:<pageimage>`), without a search. */
export function buildCommonsFileUrl(fileTitle, { width = COMMONS_THUMB_WIDTH } = {}) {
  const params = new URLSearchParams({
    action: 'query',
    titles: fileTitle,
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: String(width),
    format: 'json',
    formatversion: '2',
  });
  return `${COMMONS_API_URL}?${params.toString()}`;
}

/** Commons `ImageDescription` is often a paragraph; the prompt context keeps a short excerpt. */
const MAX_DESCRIPTION_CHARS = 300;

/** Cut `text` to at most `maxChars` characters and mark the cut with an ellipsis. */
function truncateText(text, maxChars = MAX_DESCRIPTION_CHARS) {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1).trimEnd()}…`;
}

/** Normalise one Commons page into the fields the question needs. */
export function parseCommonsImage(page) {
  const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : page?.imageinfo;
  const metadata = info?.extmetadata && typeof info.extmetadata === 'object' ? info.extmetadata : {};
  const artist = stripHtml(extmetadataValue(metadata, 'Artist'));
  const credit = stripHtml(extmetadataValue(metadata, 'Credit'));
  return {
    title: typeof page?.title === 'string' ? page.title : '',
    image: typeof info?.thumburl === 'string' ? stripTrackingParams(info.thumburl) : '',
    descriptionUrl:
      typeof info?.descriptionurl === 'string' ? stripTrackingParams(info.descriptionurl) : '',
    artist: artist || credit,
    license: stripHtml(extmetadataValue(metadata, 'LicenseShortName')),
    // Prompt context only: what the picture shows, never copied onto the question.
    description: truncateText(stripHtml(extmetadataValue(metadata, 'ImageDescription'))),
    objectName: stripHtml(extmetadataValue(metadata, 'ObjectName')),
  };
}

/** `query.pages` in both the formatversion=1 object map and the formatversion=2 array. */
function payloadPages(payload) {
  const pages = payload?.query?.pages;
  if (Array.isArray(pages)) return pages;
  if (pages && typeof pages === 'object') return Object.values(pages);
  return [];
}

/**
 * The `File:` title of a Wikipedia page's lead image from a `pageimages` response, or null when
 * the page is missing or has no `pageimage`.
 */
export function parseWikipediaPageImage(payload) {
  for (const page of payloadPages(payload)) {
    if (!page || typeof page !== 'object') continue;
    const name = typeof page.pageimage === 'string' ? page.pageimage.trim() : '';
    if (!name) continue;
    return /^file:/i.test(name) ? name : `File:${name}`;
  }
  return null;
}

/**
 * Warning line for a MediaWiki `payload.error` body. Search errors such as
 * `cirrussearch-too-busy-error` arrive with HTTP 200 and no `query.pages`, so they have to be
 * read from the body, not the status code. Returns null when the payload carries no error.
 */
export function wikimediaApiErrorWarning(label, payload) {
  const error = payload?.error;
  if (!error || typeof error !== 'object' || Array.isArray(error)) return null;
  const code = typeof error.code === 'string' && error.code.trim() ? error.code.trim() : 'unknown-error';
  const info = typeof error.info === 'string' && error.info.trim() ? ` (${error.info.trim()})` : '';
  return `${label} failed: ${code}${info}`;
}

/** Accept both the formatversion=1 object map and the formatversion=2 array of pages. */
export function parseCommonsSearch(payload) {
  const ordered = payloadPages(payload)
    .filter((page) => page && typeof page === 'object')
    .map((page, position) => ({
      page,
      position,
      index: typeof page.index === 'number' ? page.index : null,
    }));
  if (ordered.length > 0 && ordered.every((item) => item.index !== null)) {
    ordered.sort((a, b) => a.index - b.index || a.position - b.position);
  }
  return ordered.map((item) => parseCommonsImage(item.page));
}

/** Reasons an image cannot become a question; empty when it is usable. */
export function imageCandidateProblems(entry) {
  if (!entry || typeof entry !== 'object') return ['(image): entry must be an object'];
  const problems = [];
  if (!entry.image) {
    problems.push('media.image: missing 1280 px thumburl');
  } else if (!isAllowedImageUrl(entry.image)) {
    problems.push(imageUrlProblem('media.image', entry.image));
  }
  if (!entry.descriptionUrl) {
    problems.push('source.url: missing Commons descriptionurl');
  } else if (!isAllowedImageUrl(entry.descriptionUrl)) {
    problems.push(imageUrlProblem('source.url', entry.descriptionUrl));
  }
  if (!entry.license) problems.push('source.license: missing LicenseShortName');
  if (!entry.artist) problems.push('source.text: missing Artist');
  return problems;
}

/** Honour `Retry-After` on 429: delta seconds or an HTTP date, capped to 30 s. */
export function parseRetryAfter(value, now = Date.now()) {
  if (value === null || value === undefined || String(value).trim() === '') return 1000;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.min(MAX_RETRY_WAIT_MS, Math.max(0, seconds * 1000));
  const at = Date.parse(String(value));
  if (Number.isFinite(at)) return Math.min(MAX_RETRY_WAIT_MS, Math.max(0, at - now));
  return 1000;
}

/** Serial Wikimedia GET with a descriptive User-Agent and Retry-After handling on 429. */
async function fetchWikimediaJson({ url, label, fetchImpl, sleepImpl }) {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { 'user-agent': COMMONS_USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(COMMONS_TIMEOUT_MS),
    });
    if (response.status === 429 && attempt < 2) {
      await sleepImpl(parseRetryAfter(response.headers?.get?.('retry-after')));
      continue;
    }
    if (!response.ok) {
      const detail = typeof response.text === 'function' ? await response.text().catch(() => '') : '';
      throw new Error(
        `${label} returned HTTP ${response.status} ${response.statusText ?? ''}${detail ? `: ${detail.slice(0, 300)}` : ''}`.trim(),
      );
    }
    return response.json();
  }
}

/** Commons `generator=search` entries; a `payload.error` becomes a warning and no entries. */
async function fetchCommonsSearchEntries({ query, limit, fetchImpl, sleepImpl, warnings }) {
  const payload = await fetchWikimediaJson({
    url: buildCommonsSearchUrl(query, { limit }),
    label: 'Commons API',
    fetchImpl,
    sleepImpl,
  });
  const warning = wikimediaApiErrorWarning('Commons search', payload);
  if (warning) {
    warnings.push(warning);
    return [];
  }
  return parseCommonsSearch(payload);
}

/** Commons `imageinfo` for one file title; a `payload.error` becomes a warning and no entries. */
async function fetchCommonsFileEntries({ fileTitle, fetchImpl, sleepImpl, warnings }) {
  const payload = await fetchWikimediaJson({
    url: buildCommonsFileUrl(fileTitle),
    label: 'Commons API',
    fetchImpl,
    sleepImpl,
  });
  const warning = wikimediaApiErrorWarning('Commons file lookup', payload);
  if (warning) {
    warnings.push(warning);
    return [];
  }
  return parseCommonsSearch(payload);
}

/** The topic's Wikipedia page image as a `File:` title, or null when there is none. */
async function fetchWikipediaPageImage({ query, fetchImpl, sleepImpl, warnings }) {
  const payload = await fetchWikimediaJson({
    url: buildWikipediaPageImageUrl(query),
    label: 'Wikipedia API',
    fetchImpl,
    sleepImpl,
  });
  const warning = wikimediaApiErrorWarning('Wikipedia page image lookup', payload);
  if (warning) {
    warnings.push(warning);
    return null;
  }
  return parseWikipediaPageImage(payload);
}

/**
 * Candidate images for one run. An explicit `--topic` resolves through the topic's Wikipedia
 * page image first, whose Commons metadata is read by file title; when that yields no usable
 * entry the Commons `generator=search` fallback runs, which is also the only lookup without a
 * topic. `payload.error` responses are collected in `warnings` instead of silently returning
 * no images. Exported so one real lookup can be checked without a chat API key.
 */
export async function resolveTopicImages({
  topic = null,
  query = null,
  limit = 10,
  fetchImpl = globalThis.fetch,
  sleepImpl = defaultSleep,
} = {}) {
  const warnings = [];
  const topicQuery = typeof topic === 'string' ? topic.trim() : '';
  const searchQuery = (typeof query === 'string' && query.trim()) || topicQuery;
  if (topicQuery) {
    const fileTitle = await fetchWikipediaPageImage({ query: topicQuery, fetchImpl, sleepImpl, warnings });
    if (fileTitle) {
      const entries = await fetchCommonsFileEntries({ fileTitle, fetchImpl, sleepImpl, warnings });
      const usable = entries.filter((entry) => imageCandidateProblems(entry).length === 0);
      if (usable.length > 0) return { entries: usable, warnings };
    }
  }
  const entries = await fetchCommonsSearchEntries({ query: searchQuery, limit, fetchImpl, sleepImpl, warnings });
  return { entries, warnings };
}

/**
 * D043 budget gate: allowed only while the logged cumulative cost leaves room under the cap.
 * Called before every chat request, so the call that would start at or past the cap is never
 * sent.
 */
export function checkBudget({ cumulativeCost = 0, budget = DEFAULT_BUDGET_USD, reserve = 0 } = {}) {
  const spent = Number.isFinite(cumulativeCost) ? cumulativeCost : 0;
  const projected = spent + (Number.isFinite(reserve) ? reserve : 0);
  const remaining = Math.max(0, budget - spent);
  if (projected >= budget) {
    return {
      allowed: false,
      remaining,
      message: `budget cap reached (D043): logged $${spent.toFixed(4)} of $${budget.toFixed(2)}; remaining $${remaining.toFixed(4)}. Raise --budget to continue.`,
    };
  }
  return { allowed: true, remaining, message: null };
}

/** System and user messages for the one-question image request. */
export function buildImagePrompt({
  schema,
  existingIds = [],
  existingPrompts = [],
  category,
  categoryLabel = null,
  mode = 'classic',
  difficulty = null,
  image,
  pack = null,
}) {
  const schemaText = JSON.stringify(schema, null, 2);
  const ids = existingIds.length > 0 ? existingIds.join(', ') : '(none yet)';
  const fibbage = mode === 'fibbage';
  const description = typeof image.description === 'string' ? image.description.trim() : '';
  const objectName = typeof image.objectName === 'string' ? image.objectName.trim() : '';
  // Blank lines stay in the source below, so only the non-empty metadata lines are added.
  const pictureContext = [];
  if (objectName) pictureContext.push(`- Commons object name: ${objectName}`);
  if (description) pictureContext.push(`- Commons description: ${description}`);

  const system = [
    'You write Lithuanian quiz questions for Kvizeris, a local-network party quiz game.',
    'Reply with a JSON array of exactly one question object and nothing else (no prose, no markdown).',
    '',
    'The pack must satisfy this JSON Schema (draft 2020-12). Each object in the array is one',
    'entry of the "questions" array, so it must match the "#/$defs/question" definition:',
    schemaText,
    '',
    'Rules the schema cannot express:',
    '- category must be a key of the pack categories map; use the category given below.',
    '- id must be unique in the pack and a slug: lowercase latin letters, digits and dashes.',
    '- Always fill in source.text: it names where the fact comes from.',
    '',
    'The image is already chosen and must stay exactly as given:',
    `- media.image: ${image.image}`,
    `- source.text: ${image.artist}`,
    `- source.url: ${image.descriptionUrl}`,
    `- source.license: ${image.license}`,
    `- Commons file: ${image.title}`,
    ...(pictureContext.length > 0 ? ['', 'What the picture shows, from the Commons metadata:', ...pictureContext] : []),
    '',
    fibbage
      ? '- This is a fibbage question: type "fibbage", the prompt contains exactly one ___ and no choices, answers lists 1 to 3 accepted truth spellings.'
      : '- This is a classic image question: type "image", exactly 4 choices, and answers[0] is the correct choice and one of the choices.',
    '- media.alt is a short Lithuanian description of what the picture shows, without a trailing full stop; it must match the picture and the question asked about it.',
    '- Write the question only if the description confirms what the picture shows; never ask about details no metadata or visible feature supports.',
    '- The prompt must work when read aloud and be answerable by looking at the picture.',
    '',
    'Ids already used in this pack — never reuse one:',
    ids,
    '',
    'Existing prompts — never repeat the same question:',
    existingPrompts.length > 0 ? existingPrompts.map((prompt) => `- ${prompt}`).join('\n') : '(none yet)',
    '',
    'Lithuanian tone and style rules (R5 section 4):',
    ...TONE_RULES.map((rule) => `- ${rule}`),
    ...(fibbage
      ? ['', 'Fibbage tone and content rules (D044 / S23):', ...FIBBAGE_IMAGE_TONE.map((rule) => `- ${rule}`)]
      : []),
    '',
    'Answers and choices stay short, in Lithuanian, and factually correct.',
  ].join('\n');

  const request = [
    `One ${fibbage ? 'fibbage' : 'image'} question in Lithuanian about the image above for the category "${category}"${categoryLabel ? ` (label: "${categoryLabel}")` : ''}${pack ? ` in pack "${pack}"` : ''}.`,
    `Type: ${fibbage ? 'fibbage' : 'image'}.`,
    difficulty ? `Difficulty: ${difficulty}.` : 'Difficulty: easy or medium.',
    'Return only the JSON array with one question object.',
  ].join(' ');

  return { system, user: request };
}

/**
 * Put the fixed image, attribution and flag values onto the model's question. Classic keeps
 * the four choices; fibbage strips any choices the model added.
 */
export function assembleImageQuestion(candidate, { image, category, difficulty = null, mode = 'classic' }) {
  const base = candidate && typeof candidate === 'object' && !Array.isArray(candidate) ? candidate : {};
  const fibbage = mode === 'fibbage';
  const alt = typeof base.media?.alt === 'string' && base.media.alt.trim()
    ? base.media.alt.trim()
    : typeof base.alt === 'string'
      ? base.alt.trim()
      : '';
  const question = {
    id: base.id,
    category,
    difficulty: difficulty ?? base.difficulty,
    type: fibbage ? 'fibbage' : 'image',
    prompt: base.prompt,
    answers: Array.isArray(base.answers) ? base.answers : [],
  };
  if (!fibbage && Array.isArray(base.choices)) question.choices = base.choices;
  question.media = { image: image.image, alt };
  question.source = {
    text: image.artist,
    url: image.descriptionUrl,
    license: image.license,
  };
  return question;
}

/**
 * Image-specific rules on top of the schema and the shared cross-field checks: classic needs
 * exactly 4 choices with answers[0] among them; fibbage needs exactly one blank and 1-3
 * answers; both need a Lithuanian alt text and https Commons/upload/thumb URLs.
 */
export function imageQuestionProblems(question, { mode = 'classic', categories = null } = {}) {
  const problems = [];
  const alt = question?.media?.alt;
  if (typeof alt !== 'string' || alt.trim() === '') {
    problems.push('media.alt: image questions need a Lithuanian alt text');
  }
  if (mode === 'fibbage') {
    const blankCount = typeof question?.prompt === 'string' ? question.prompt.split('___').length - 1 : 0;
    if (blankCount !== 1) {
      problems.push(`prompt: fibbage prompt must contain exactly one "___", found ${blankCount}`);
    }
    const answers = Array.isArray(question?.answers) ? question.answers : [];
    if (answers.length < 1 || answers.length > 3) {
      problems.push(`answers: fibbage questions need 1 to 3 accepted answers, got ${answers.length}`);
    }
    if (question && 'choices' in question) {
      problems.push('choices: fibbage questions must not have choices');
    }
  } else {
    const choices = Array.isArray(question?.choices) ? question.choices : [];
    if (choices.length !== 4) {
      problems.push(`choices: image questions need exactly 4 choices, got ${choices.length}`);
    }
    const answer = Array.isArray(question?.answers) ? question.answers[0] : undefined;
    if (answer !== undefined && !choices.includes(answer)) {
      problems.push(`answers[0]: "${answer}" is not one of the choices`);
    }
  }
  for (const [field, value] of [
    ['media.image', question?.media?.image],
    ['source.url', question?.source?.url],
  ]) {
    if (typeof value === 'string' && value.length > 0 && !isAllowedImageUrl(value)) {
      problems.push(imageUrlProblem(field, value));
    }
  }
  return uniqueByField([...problems, ...validateQuestion(question, categories)]);
}

/**
 * Resolve candidate images for the topic (Wikipedia page image first, Commons search as the
 * fallback), ask the model for one question per image and append the kept ones to the pack.
 * `fetchImpl` and `sleepImpl` are injected so tests never touch the network. `warnings` holds
 * one line per Commons/Wikipedia API `payload.error`; the run throws instead when such an
 * error leaves no images at all.
 * @returns {Promise<{ kept: number, dropped: Array<object>, packPath: string, packQuestionCount: number | null, calls: Array<{ title: string, usage: object | null }>, usage: object | null, budgetMessage: string | null, warnings: string[], logPath: string }>}
 */
export async function generateImageQuestions({
  packSlug,
  category,
  categoryLabel = null,
  topic = null,
  count,
  mode = 'classic',
  difficulty = null,
  budget = DEFAULT_BUDGET_USD,
  packPath: targetPath = null,
  schema = null,
  apiKey,
  baseUrl = DEFAULT_BASE_URL,
  model = DEFAULT_MODEL,
  fetchImpl = globalThis.fetch,
  logPath = null,
  sleepImpl = defaultSleep,
}) {
  if (!apiKey) throw new Error('missing API key: set LLM_API_KEY (or OPENROUTER_API_KEY)');
  if (typeof fetchImpl !== 'function') throw new Error('fetch is not available (Node 20+ required)');

  const problem = requestProblem({ count, difficulty });
  if (problem !== null) throw new Error(problem);
  if (!IMAGE_MODES.includes(mode)) {
    throw new Error(`--mode must be one of: ${IMAGE_MODES.join(', ')}, got "${mode}"`);
  }
  if (typeof budget !== 'number' || !Number.isFinite(budget) || budget <= 0) {
    throw new Error(`--budget must be a positive USD amount, got "${budget}"`);
  }

  assertSlug(packSlug, '--pack');
  assertSlug(category, '--category');

  const resolvedPath = targetPath ?? path.join(questionsDir, `${packSlug}.json`);
  if (!targetPath && !isInsideQuestionsDir(resolvedPath)) {
    throw new Error(`refusing to write outside data/questions/: ${resolvedPath}`);
  }

  const packSchema = schema ?? JSON.parse(readFileSync(schemaPath, 'utf8'));
  const existingPack = existsSync(resolvedPath) ? JSON.parse(readFileSync(resolvedPath, 'utf8')) : null;
  const existingQuestions = Array.isArray(existingPack?.questions) ? existingPack.questions : [];
  const existingIds = existingQuestions.map((question) => question?.id).filter((id) => typeof id === 'string');
  const existingPrompts = existingQuestions
    .map((question) => question?.prompt)
    .filter((prompt) => typeof prompt === 'string');
  const knownCategories =
    existingPack?.categories && typeof existingPack.categories === 'object' && !Array.isArray(existingPack.categories)
      ? { ...existingPack.categories, [category]: categoryLabel || deriveLabel(category) }
      : { [category]: categoryLabel || deriveLabel(category) };

  const logFile = logPath ?? defaultLogPath;
  const query =
    (typeof topic === 'string' && topic.trim()) || categoryLabel || category.replace(/-/g, ' ');
  const limit = Math.min(50, Math.max(10, count * 2));

  const { entries, warnings } = await resolveTopicImages({ topic, query, limit, fetchImpl, sleepImpl });
  // A `payload.error` body (`cirrussearch-too-busy-error`) carries no pages: with nothing to
  // work from the run fails instead of silently reporting `kept 0, dropped 0`.
  if (entries.length === 0 && warnings.length > 0) throw new Error(warnings.join('; '));

  const usable = [];
  const dropped = [];
  for (const entry of entries) {
    const problems = imageCandidateProblems(entry);
    if (problems.length > 0) {
      dropped.push({
        index: dropped.length,
        id: null,
        title: entry.title || null,
        reason: problems.join('; '),
      });
      continue;
    }
    usable.push(entry);
  }

  const kept = [];
  const calls = [];
  const allIds = [...existingIds];
  const allPrompts = [...existingPrompts];
  let budgetMessage = null;
  let lastUsage = null;

  for (const entry of usable.slice(0, count)) {
    // D043: check the running total before each chat call; never send the call past the cap.
    const gate = checkBudget({ cumulativeCost: readCumulativeCost(logFile), budget });
    if (!gate.allowed) {
      budgetMessage = gate.message;
      break;
    }

    const promptType = mode === 'fibbage' ? 'fibbage' : 'image';
    const { system, user } = buildImagePrompt({
      schema: packSchema,
      existingIds: allIds,
      existingPrompts: allPrompts,
      category,
      categoryLabel,
      mode,
      difficulty,
      image: entry,
      pack: packSlug,
    });
    const messages = { system, user };

    const requestUrl = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const requestBody = {
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    };
    if (isOpenRouterBaseUrl(baseUrl)) requestBody.usage = { include: true };

    const startedAt = Date.now();
    let content = null;
    let usage = null;
    let candidates = null;
    try {
      const response = await fetchImpl(requestUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        const detail = typeof response.text === 'function' ? await response.text().catch(() => '') : '';
        throw new Error(
          `chat API returned HTTP ${response.status} ${response.statusText ?? ''}${detail ? `: ${detail.slice(0, 500)}` : ''}`.trim(),
        );
      }
      const payload = await response.json();
      usage = normaliseUsage(payload?.usage);
      const reply = payload?.choices?.[0]?.message?.content;
      if (typeof reply !== 'string') throw new Error('chat API reply has no choices[0].message.content');
      content = reply;
      candidates = parseResponse(reply);
      lastUsage = usage;
    } catch (error) {
      try {
        appendLog(
          buildLogRecord({
            baseUrl,
            model,
            pack: packSlug,
            category,
            requested: { count: 1, type: promptType, difficulty },
            durationMs: Date.now() - startedAt,
            messages,
            replyText: content,
            usage,
            kept: 0,
            dropped: [],
            packQuestionCount: null,
            error: redactSecret(error && typeof error.message === 'string' ? error.message : String(error), apiKey),
          }),
          logFile,
        );
      } catch {
        // Never mask the original failure with a logging failure.
      }
      throw error;
    }

    calls.push({ title: entry.title || null, usage });

    let keptQuestion = null;
    let dropReason = null;
    const raw = candidates?.[0];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      dropReason = 'model reply contained no question';
    } else {
      const question = assembleImageQuestion(raw, { image: entry, category, difficulty, mode });
      const problems = imageQuestionProblems(question, { mode, categories: knownCategories });
      if (problems.length > 0) {
        dropReason = problems.join('; ');
      } else {
        const filtered = filterAndDedupe([question], {
          existingIds: allIds,
          existingPrompts: allPrompts,
          categories: knownCategories,
        });
        if (filtered.kept.length === 0) {
          dropReason = filtered.dropped[0]?.reason ?? 'dropped';
        } else {
          keptQuestion = filtered.kept[0];
          kept.push(keptQuestion);
          allIds.push(keptQuestion.id);
          allPrompts.push(keptQuestion.prompt);
        }
      }
    }

    if (dropReason !== null) {
      dropped.push({
        index: dropped.length,
        id: typeof candidates?.[0]?.id === 'string' ? candidates[0].id : null,
        title: entry.title || null,
        reason: dropReason,
      });
    }

    appendLog(
      buildLogRecord({
        baseUrl,
        model,
        pack: packSlug,
        category,
        requested: { count: 1, type: promptType, difficulty },
        durationMs: Date.now() - startedAt,
        messages,
        replyText: content,
        usage,
        kept: keptQuestion ? 1 : 0,
        dropped: dropReason === null ? [] : [{ index: 0, reason: dropReason }],
        packQuestionCount: null,
        error: null,
      }),
      logFile,
    );
  }

  let packQuestionCount = null;
  if (kept.length > 0) {
    const merged = mergePack(existingPack, {
      slug: packSlug,
      category,
      label: categoryLabel,
      questions: kept,
    });
    const check = validatePack(merged, packSchema);
    if (!check.ok) throw new Error(`merged pack is invalid: ${check.problems.join('; ')}`);
    mkdirSync(path.dirname(resolvedPath), { recursive: true });
    writePackAtomic(resolvedPath, `${JSON.stringify(merged, null, 2)}\n`);
    packQuestionCount = merged.questions.length;
  }

  return {
    kept: kept.length,
    dropped,
    packPath: resolvedPath,
    packQuestionCount,
    calls,
    usage: lastUsage,
    budgetMessage,
    warnings,
    logPath: logFile,
  };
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
  --count <n>            How many questions to request (1-50)
  --type <type>          multiple_choice | true_false | fibbage | image | audio (optional)
  --difficulty <level>   easy | medium | hard (optional)
  --label <label>        Lithuanian label for the category when the pack is created
                         or the category is new (optional, derived from the slug;
                         pass --label for anything but a single-word slug)
  --help                 Print this usage and exit 0

  npm run questions:image -- --pack <pack> --category <slug> --count <n> [options]
      Pick Wikimedia Commons bitmap images for the category, ask the chat API
      for one Lithuanian question about each image (with attribution) and
      append the kept ones to data/questions/<pack>.json. The image is used
      through its 1280 px https thumbnail; image bytes are never downloaded.

Options for questions:image:
  --pack <pack>          Pack file name without .json (data/questions/<pack>.json)
  --category <slug>      Category slug the questions must use
  --topic <query>        Topic to look up, e.g. --topic "Eiffel Tower": the
                         Wikipedia page image of the topic is tried first, then a
                         Wikimedia Commons search
                         (default: --label, or the category slug with spaces)
  --count <n>            How many image questions to generate (1-50)
  --mode <mode>          classic (type image, 4 choices) | fibbage (type fibbage,
                         one ___ blank, 1-3 answers, no choices); default classic
  --difficulty <level>   easy | medium | hard (optional)
  --budget <usd>         Hard USD cap checked against the cumulative cost in
                         logs/questions-ai.jsonl before each chat call
                         (default ${DEFAULT_BUDGET_USD.toFixed(2)}); the run stops at the cap
  --label <label>        Lithuanian label for the category when the pack is created
                         or the category is new (optional, derived from the slug)
  --help                 Print this usage and exit 0

Logging:
  Each chat call appends one JSON line to logs/questions-ai.jsonl (gitignored);
  the API key is never logged. A token and cost summary is printed after each run.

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
  const { flags, positionals } = parseArgs(argv);
  // B052: like `runAi`, `--help` wins over the positionals: usage and exit 0, and the
  // listed packs are not validated. Harmless, and the same rule in both subcommands.
  if (flags.help || flags.h) {
    console.log(USAGE);
    return 0;
  }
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

function displayLogPath(target) {
  const relative = path.relative(projectRoot, target);
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative) ? relative : target;
}

function printUsageReport(usage, logPath, label = '') {
  console.log(`${label ? `${label} ` : ''}${formatUsageSummary(usage)}`);
  console.log(`log: ${displayLogPath(logPath)}`);
  console.log(`logged cost so far: ${formatCost(readCumulativeCost(logPath))}`);
}

/** Sum every call's usage so the image run summary is not just the last call. */
function sumCallUsage(calls) {
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  let cost = null;
  for (const call of calls) {
    const usage = call?.usage;
    promptTokens += numericOrNull(usage?.prompt_tokens) ?? 0;
    completionTokens += numericOrNull(usage?.completion_tokens) ?? 0;
    totalTokens += numericOrNull(usage?.total_tokens) ?? 0;
    const callCost = numericOrNull(usage?.cost);
    if (callCost !== null) cost = (cost ?? 0) + callCost;
  }
  return { prompt_tokens: promptTokens, completion_tokens: completionTokens, total_tokens: totalTokens, cost };
}

/**
 * Run the `ai` subcommand. The options let tests inject a fake fetch, a temp log path and a
 * controlled environment without touching the network or the real `logs/` folder.
 * @returns {Promise<number>} process exit code
 */
export async function runAi(argv, options = {}) {
  const { fetchImpl = globalThis.fetch, logPath = null, env = null } = options ?? {};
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
  const type = typeof flags.type === 'string' ? flags.type : null;
  const difficulty = typeof flags.difficulty === 'string' ? flags.difficulty : null;
  const problem = requestProblem({ count, rawCount: flags.count, type, difficulty });
  if (problem !== null) {
    console.error(problem);
    return 1;
  }

  let resolvedEnv = env;
  if (resolvedEnv === null || resolvedEnv === undefined) {
    loadEnvFile();
    resolvedEnv = process.env;
  }
  const { apiKey, baseUrl, model } = resolveLlmConfig(resolvedEnv);
  if (!apiKey) {
    console.error('questions:ai needs an API key: set LLM_API_KEY (or OPENROUTER_API_KEY) in the environment or in .env');
    return 1;
  }

  const logTarget = logPath ?? defaultLogPath;

  try {
    const result = await generateAndAppend({
      packSlug: String(flags.pack),
      category: String(flags.category),
      categoryLabel: typeof flags.label === 'string' ? flags.label : null,
      count,
      type,
      difficulty,
      apiKey,
      baseUrl,
      model,
      fetchImpl,
      logPath: logTarget,
    });

    // B023: a zero-kept run writes nothing, so do not print a path as if it did.
    const target = result.kept === 0
      ? ' (nothing written)'
      : ` -> ${path.relative(projectRoot, result.packPath)}`;
    console.log(`kept ${result.kept}, dropped ${result.dropped.length}${target}`);
    for (const item of result.dropped) {
      console.log(`  dropped #${item.index + 1}${item.id ? ` (${item.id})` : ''}: ${item.reason}`);
    }
    printUsageReport(result.usage, result.logPath ?? logTarget);
    return 0;
  } catch (error) {
    console.error(`questions:ai failed: ${error.message}`);
    const record = error && typeof error === 'object' ? error.logRecord : null;
    if (record) printUsageReport(record.usage, logTarget);
    return 1;
  }
}

/**
 * Run the `image` subcommand. Options let tests inject a fake fetch, a temp pack and log
 * path and a controlled environment without touching the network or `data/questions/`.
 * @returns {Promise<number>} process exit code
 */
export async function runImage(argv, options = {}) {
  const { fetchImpl = globalThis.fetch, logPath = null, env = null, packPath = null, sleepImpl } =
    options ?? {};
  const { flags } = parseArgs(argv);
  if (flags.help || flags.h) {
    console.log(USAGE);
    return 0;
  }

  const missing = ['pack', 'category', 'count'].filter(
    (name) => typeof flags[name] !== 'string' || flags[name] === '',
  );
  if (missing.length > 0) {
    console.error(
      `questions:image needs a value for: ${missing.map((name) => `--${name}`).join(', ')}\n`,
    );
    console.error(USAGE);
    return 1;
  }

  const count = Number(flags.count);
  const difficulty = typeof flags.difficulty === 'string' ? flags.difficulty : null;
  const mode = typeof flags.mode === 'string' ? flags.mode : 'classic';

  // A bare `--budget` or `--topic` parses to `true`; reject it rather than turning
  // `Number(true) === 1` into a silent $1.00 cap or searching for the literal "true".
  if (flags.budget !== undefined && (typeof flags.budget !== 'string' || flags.budget.trim() === '')) {
    console.error('--budget needs a USD amount, e.g. --budget 2.00');
    return 1;
  }
  if (flags.topic !== undefined && (typeof flags.topic !== 'string' || flags.topic.trim() === '')) {
    console.error('--topic needs a Commons search query, e.g. --topic "Eiffel Tower"');
    return 1;
  }
  const budget = flags.budget === undefined ? DEFAULT_BUDGET_USD : Number(flags.budget);
  const topic = typeof flags.topic === 'string' ? flags.topic.trim() : null;

  const problem = requestProblem({ count, rawCount: flags.count, difficulty });
  if (problem !== null) {
    console.error(problem);
    return 1;
  }
  if (!IMAGE_MODES.includes(mode)) {
    console.error(`--mode must be one of: ${IMAGE_MODES.join(', ')}, got "${mode}"`);
    return 1;
  }
  if (!Number.isFinite(budget) || budget <= 0) {
    console.error(`--budget must be a positive USD amount, got "${flags.budget}"`);
    return 1;
  }

  let resolvedEnv = env;
  if (resolvedEnv === null || resolvedEnv === undefined) {
    loadEnvFile();
    resolvedEnv = process.env;
  }
  const { apiKey, baseUrl, model } = resolveLlmConfig(resolvedEnv);
  if (!apiKey) {
    console.error(
      'questions:image needs an API key: set LLM_API_KEY (or OPENROUTER_API_KEY) in the environment or in .env',
    );
    return 1;
  }

  const logTarget = logPath ?? defaultLogPath;

  try {
    const result = await generateImageQuestions({
      packSlug: String(flags.pack),
      category: String(flags.category),
      categoryLabel: typeof flags.label === 'string' ? flags.label : null,
      topic,
      count,
      mode,
      difficulty,
      budget,
      packPath,
      apiKey,
      baseUrl,
      model,
      fetchImpl,
      logPath: logTarget,
      sleepImpl,
    });

    // A MediaWiki `payload.error` (`cirrussearch-too-busy-error`) comes back as HTTP 200, so
    // it is reported as a stderr warning rather than failing silently.
    for (const warning of result.warnings) console.error(warning);

    result.calls.forEach((call, index) => {
      console.log(`call ${index + 1} (${call.title || 'image'}): ${formatUsageSummary(call.usage)}`);
    });
    // B023: a zero-kept run writes nothing, so do not print a path as if it did.
    const target =
      result.kept === 0 ? ' (nothing written)' : ` -> ${path.relative(projectRoot, result.packPath)}`;
    console.log(`kept ${result.kept}, dropped ${result.dropped.length}${target}`);
    for (const item of result.dropped) {
      const label = [item.id ? `(${item.id})` : '', item.title ? `[${item.title}]` : '']
        .filter(Boolean)
        .join(' ');
      console.log(`  dropped #${item.index + 1}${label ? ` ${label}` : ''}: ${item.reason}`);
    }
    if (result.budgetMessage) console.log(result.budgetMessage);
    printUsageReport(sumCallUsage(result.calls), result.logPath ?? logTarget, 'run total:');
    return 0;
  } catch (error) {
    console.error(`questions:image failed: ${error.message}`);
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
  if (command === 'image') return runImage(rest);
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

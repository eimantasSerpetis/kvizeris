import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  USAGE,
  appendLog,
  buildLogRecord,
  buildPrompt,
  deriveLabel,
  filterAndDedupe,
  formatUsageSummary,
  generateAndAppend,
  isOpenRouterBaseUrl,
  mergePack,
  parseEnvFile,
  parseResponse,
  readCumulativeCost,
  resolveLlmConfig,
  runAi,
  validatePack,
  validateQuestion,
  writePackAtomic,
  type LogRecord,
  type QuestionPackFile,
  type QuestionRecord,
} from '../scripts/questions.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJson<T>(relativePath: string): T {
  return JSON.parse(readFileSync(path.join(projectRoot, relativePath), 'utf8')) as T;
}

const schema = readJson<Record<string, unknown>>('schemas/question-pack.v1.schema.json');
const seedPack = readJson<QuestionPackFile>('tests/fixtures/questions/lt-basics.json');

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'kvizeris-questions-'));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function generatedQuestion(overrides: Partial<QuestionRecord> = {}): QuestionRecord {
  return {
    id: 'geografija-101',
    category: 'geografija',
    difficulty: 'easy',
    type: 'multiple_choice',
    prompt: 'Kuri yra aukščiausia Lietuvos kalva?',
    answers: ['Aukštojas'],
    choices: ['Aukštojas', 'Juozapinė', 'Birutės kalnas', 'Medvėgalis'],
    source: { text: 'TEST' },
    ...overrides,
  };
}

describe('validatePack cross-field rules', () => {
  it('accepts the seed pack', () => {
    const result = validatePack(seedPack);
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('names a duplicate id, an unknown category and an answer outside choices', () => {
    const broken = structuredClone(seedPack);
    broken.questions[1]!.id = broken.questions[0]!.id;
    broken.questions[2]!.category = 'sportas';
    broken.questions[0]!.answers = ['Vilna'];

    const result = validatePack(broken);
    expect(result.ok).toBe(false);
    const problems = result.problems.join('\n');
    expect(problems).toContain('questions[1].id');
    expect(problems).toContain('duplicate id');
    expect(problems).toContain('questions[2].category');
    expect(problems).toContain('sportas');
    expect(problems).toContain('questions[0].answers[0]');
    expect(problems).toContain('Vilna');
  });

  it('rejects a fibbage question without a blank and an image question without media', () => {
    const broken = structuredClone(seedPack);
    const fibbage = broken.questions[2]!;
    fibbage.prompt = 'Vilnius įsikūręs prie Neries upės.';
    broken.questions.push({
      id: 'istorija-099',
      category: 'istorija',
      difficulty: 'medium',
      type: 'image',
      prompt: 'Kas pavaizduota nuotraukoje?',
      answers: ['Trakų pilis'],
      choices: ['Trakų pilis', 'Gedimino pilis'],
    });

    const result = validatePack(broken);
    const problems = result.problems.join('\n');
    expect(problems).toContain('questions[2].prompt');
    expect(problems).toContain('questions[6].media.image');
    expect(problems).toContain('questions[6].source');
  });

  it('accepts a fibbage question with a media block and no choices (S20)', () => {
    const pack = structuredClone(seedPack);
    pack.questions.push({
      id: 'geografija-604',
      category: 'geografija',
      difficulty: 'medium',
      type: 'fibbage',
      prompt: 'Šioje saloje telpa net ___ valstybės.',
      answers: ['3', 'trys'],
      media: {
        image:
          'https://upload.wikimedia.org/wikipedia/commons/thumb/3/35/Example.jpg/1280px-Example.jpg',
        alt: 'Kinabalu kalnas ir atogrąžų miškas Borneo saloje',
      },
      source: {
        text: 'kallerna (Wikimedia Commons)',
        url: 'https://commons.wikimedia.org/wiki/File:Example.jpg',
        license: 'CC BY-SA 4.0',
      },
    });

    const result = validatePack(pack);
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
    // The cross-field validator neither demands choices nor rejects the media block.
    expect(validateQuestion(pack.questions[pack.questions.length - 1], pack.categories)).toEqual(
      [],
    );
  });

  it('reports the category "constructor" as unknown (prototype keys do not count)', () => {
    const broken = structuredClone(seedPack);
    broken.questions[0]!.category = 'constructor';

    const result = validatePack(broken);
    expect(result.ok).toBe(false);
    const problems = result.problems.join('\n');
    expect(problems).toContain('questions[0].category');
    expect(problems).toContain('"constructor" is not a key of the pack categories map');
  });
});

describe('cross-field messages win over schema errors (B020)', () => {
  it('keeps the readable fibbage lines instead of the raw ajv messages', () => {
    const broken = structuredClone(seedPack);
    const fibbage = broken.questions[2]!;
    fibbage.prompt = 'Vilnius įsikūręs prie Neries upės.';
    fibbage.choices = ['Neris', 'Nemunas'];

    const result = validatePack(broken);
    expect(result.ok).toBe(false);
    const problems = result.problems.join('\n');
    expect(problems).toContain('questions[2].prompt: fibbage prompt must contain "___"');
    expect(problems).toContain('questions[2].choices: fibbage questions must not have choices');
    expect(problems).not.toContain('boolean schema is false');
    expect(problems).not.toContain('must match pattern');

    const single = validateQuestion(fibbage).join('\n');
    expect(single).toContain('prompt: fibbage prompt must contain "___"');
    expect(single).toContain('choices: fibbage questions must not have choices');
    expect(single).not.toContain('boolean schema is false');
    expect(single).not.toContain('must match pattern');
  });
});

describe('buildPrompt', () => {
  it('contains the schema, the existing ids and the Lithuanian tone rules', () => {
    const { system, user } = buildPrompt({
      schema,
      existingIds: seedPack.questions.map((question) => question.id),
      existingPrompts: seedPack.questions.map((question) => question.prompt),
      category: 'geografija',
      count: 3,
    });

    expect(system).toContain('"$defs"');
    expect(system).toContain('"schemaVersion"');
    expect(system).toContain('geografija-001');
    expect(system).toContain('istorija-003');
    expect(system).toContain('Lithuanian tone and style rules');
    expect(system).toContain('about 25 words at most');
    expect(system).toContain('never the formal');
    expect(system).not.toContain('undefined');
    expect(user).toContain('Exactly 3 questions');
    expect(user).toContain('geografija');
  });

  it('asks for one question in the singular', () => {
    const { system, user } = buildPrompt({ schema, category: 'geografija', count: 1 });
    expect(user).toContain('Exactly 1 question ');
    expect(system).toContain('(none yet)');
  });

  it('carries the revised proper-names rule with one correct and one wrong example (D047)', () => {
    const { system } = buildPrompt({ schema, category: 'filmas', count: 1 });

    // Only titles of works stay in their original language; names keep their Lithuanian form.
    expect(system).toContain(
      'Titles of works (film, song, album, book, game, painting, sculpture) stay in their original language',
    );
    expect(system).toContain('are never translated into Lithuanian');
    expect(system).toContain(
      'Foreign person and character names keep their traditional Lithuanian form (Džeimsas Kameronas, Haris Poteris)',
    );
    expect(system).toContain('foreign place and country names stay Lithuanian (Vokietija, Lenkija)');
    expect(system).toContain('Lithuanian names stay Lithuanian');
    expect(system).toContain('A foreign work title stays uninflected in Lithuanian quotes');
    expect(system).toContain('take ordinary Lithuanian case endings');

    // The example pair uses a work title, never a person name.
    expect(system).toContain('Correct example: "Kas režisavo filmą „Titanic“?"');
    expect(system).toContain('Wrong example: "Kas režisavo filmą „Titanikas“?"');
    expect(system).not.toContain('The Godfather');
    expect(system).not.toContain('Krikštatėvis');
    expect(system).not.toContain('Proper names stay in their original language');
    expect(system).not.toContain('brand, organisation');
  });

  it('states the fibbage and true_false rules without claiming enforcement (B021)', () => {
    const { system } = buildPrompt({ schema, category: 'geografija', count: 1 });
    expect(system).not.toContain('which the validator also enforces');
    expect(system).not.toContain('contains ___ exactly once');
    expect(system).toContain('fibbage: prompt contains ___');
    expect(system).toContain('The validator does not enforce the two Tiesa/Netiesa strings');
  });

  it('appends the D044/S23 fibbage tone block only for fibbage prompts', () => {
    const fibbage = buildPrompt({ schema, category: 'geografija', count: 1, type: 'fibbage' });
    expect(fibbage.system).toContain('Fibbage tone and content rules (D044 / S23)');

    const classic = buildPrompt({ schema, category: 'geografija', count: 1 });
    expect(classic.system).not.toContain('Fibbage tone and content rules (D044 / S23)');
  });
});

describe('parseResponse', () => {
  it('parses a fenced json reply', () => {
    const reply = [
      'Sure, here you go:',
      '```json',
      JSON.stringify([generatedQuestion()], null, 2),
      '```',
    ].join('\n');
    const parsed = parseResponse(reply);
    expect(parsed).toHaveLength(1);
    expect((parsed[0] as QuestionRecord).id).toBe('geografija-101');
  });

  it('parses bare json and an object wrapper', () => {
    expect(parseResponse(JSON.stringify([generatedQuestion()]))).toHaveLength(1);
    expect(parseResponse(JSON.stringify({ questions: [generatedQuestion()] }))).toHaveLength(1);
  });

  it('throws on a reply that is not json', () => {
    expect(() => parseResponse('Atsiprašau, negaliu')).toThrow(/not valid JSON/);
  });

  it('throws on a JSON object reply without a questions array (B022)', () => {
    expect(() => parseResponse(JSON.stringify({ pack: 'lt-temp' }))).toThrow(
      /must be a JSON array of questions/,
    );
  });
});

describe('filterAndDedupe', () => {
  it('keeps valid questions and drops invalid, duplicate ids and duplicate prompts', () => {
    const existingIds = seedPack.questions.map((question) => question.id);
    const existingPrompts = seedPack.questions.map((question) => question.prompt);

    const candidates: unknown[] = [
      generatedQuestion(),
      generatedQuestion({ id: 'geografija-102', prompt: 'Kokio aukščio yra Aukštojas?' }),
      generatedQuestion({ id: 'geografija-101', prompt: 'Kita klausimo formuluotė?' }),
      generatedQuestion({
        id: 'geografija-103',
        prompt: 'KURI YRA LIETUVOS SOSTINĖ?',
      }),
      generatedQuestion({ id: 'geografija-104', prompt: 'Kiek ežerų turi Lietuva?', answers: ['Nedaug'] }),
    ];

    const { kept, dropped } = filterAndDedupe(candidates, {
      existingIds,
      existingPrompts,
      categories: seedPack.categories,
    });

    expect(kept.map((question) => question.id)).toEqual(['geografija-101', 'geografija-102']);
    expect(dropped).toHaveLength(3);
    expect(dropped[0]!.reason).toContain('duplicate id');
    expect(dropped[1]!.reason).toContain('prompt duplicates');
    expect(dropped[2]!.reason).toContain('answers[0]');
  });
});

describe('mergePack', () => {
  it('appends kept questions and the merged pack still validates', () => {
    const { kept } = filterAndDedupe([generatedQuestion()], {
      existingIds: seedPack.questions.map((question) => question.id),
      categories: seedPack.categories,
    });

    const merged = mergePack(seedPack, { slug: 'lt-basics', category: 'geografija', questions: kept });

    expect(kept).toHaveLength(1);
    expect(merged.questions).toHaveLength(seedPack.questions.length + 1);
    expect(validatePack(merged)).toEqual({ ok: true, problems: [] });
  });

  it('creates a new pack and adds an unseen category', () => {
    const fresh = mergePack(null, {
      slug: 'lt-extra',
      category: 'gamta',
      questions: [generatedQuestion({ id: 'gamta-001', category: 'gamta' })],
    });
    expect(fresh.schemaVersion).toBe(1);
    expect(fresh.pack).toBe('lt-extra');
    expect(fresh.categories).toEqual({ gamta: 'Gamta' });
    expect(validatePack(fresh).ok).toBe(true);

    const extended = mergePack(seedPack, {
      slug: 'lt-basics',
      category: 'sportas',
      label: 'Sportas',
      questions: [generatedQuestion({ id: 'sportas-001', category: 'sportas' })],
    });
    expect(extended.categories.sportas).toBe('Sportas');
    expect(validatePack(extended).ok).toBe(true);
  });

  it('adds the category "constructor" as an own key instead of skipping it', () => {
    const merged = mergePack(seedPack, {
      slug: 'lt-basics',
      category: 'constructor',
      label: 'Konstruktorius',
      questions: [generatedQuestion({ id: 'constructor-001', category: 'constructor' })],
    });
    expect(Object.hasOwn(merged.categories, 'constructor')).toBe(true);
    expect(merged.categories.constructor).toBe('Konstruktorius');
    expect(validatePack(merged).ok).toBe(true);
  });
});

describe('generateAndAppend', () => {
  it('appends a canned reply to a temp pack without calling the network', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'lt-temp.json');
    writeFileSync(
      packPath,
      `${JSON.stringify(
        {
          schemaVersion: 1,
          pack: 'lt-temp',
          categories: { geografija: 'Geografija' },
          questions: [seedPack.questions[0]],
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    const canned = [
      generatedQuestion({ id: 'geografija-201', prompt: 'Kuri upė teka pro Vilnių?' }),
      generatedQuestion({ id: 'geografija-201', prompt: 'Kitas klausimas apie upę?' }),
      generatedQuestion({ id: 'geografija-202', prompt: 'Kuri yra Lietuvos sostinė?' }),
    ];

    const calls: Array<{ url: string; body: string }> = [];
    const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: String(init?.body ?? '') });
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({
          choices: [{ message: { content: `\`\`\`json\n${JSON.stringify(canned)}\n\`\`\`` } }],
        }),
        text: async () => '',
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const result = await generateAndAppend({
      packSlug: 'lt-temp',
      category: 'geografija',
      count: 3,
      packPath,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9/v1',
      model: 'test-model',
      fetchImpl: fakeFetch,
      logPath: path.join(dir, 'logs', 'questions-ai.jsonl'),
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('http://localhost:9/v1/chat/completions');
    expect(calls[0]!.body).toContain('test-model');
    expect(calls[0]!.body).toContain('geografija-001');

    expect(result.kept).toBe(1);
    expect(result.dropped).toHaveLength(2);
    expect(result.dropped[0]!.reason).toContain('duplicate id');
    expect(result.dropped[1]!.reason).toContain('prompt duplicates');

    const written = JSON.parse(readFileSync(packPath, 'utf8')) as QuestionPackFile;
    expect(written.questions.map((question) => question.id)).toEqual([
      'geografija-001',
      'geografija-201',
    ]);
    expect(validatePack(written)).toEqual({ ok: true, problems: [] });
    expect(existsSync(`${packPath}.tmp`)).toBe(false);
  });

  it('creates the pack file when it is missing', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'lt-new.json');
    const fakeFetch = (async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify([generatedQuestion({ id: 'gamta-001', category: 'gamta' })]),
            },
          },
        ],
      }),
      text: async () => '',
    })) as unknown as typeof fetch;

    const result = await generateAndAppend({
      packSlug: 'lt-new',
      category: 'gamta',
      categoryLabel: 'Gamta',
      count: 1,
      packPath,
      apiKey: 'test-key',
      fetchImpl: fakeFetch,
      logPath: path.join(dir, 'logs', 'questions-ai.jsonl'),
    });

    expect(result.kept).toBe(1);
    const written = JSON.parse(readFileSync(packPath, 'utf8')) as QuestionPackFile;
    expect(written.schemaVersion).toBe(1);
    expect(written.pack).toBe('lt-new');
    expect(written.categories).toEqual({ gamta: 'Gamta' });
    expect(validatePack(written).ok).toBe(true);
  });

  it('throws when the API key is missing or the request fails', async () => {
    await expect(
      generateAndAppend({ packSlug: 'lt-temp', category: 'geografija', count: 1, apiKey: '' }),
    ).rejects.toThrow(/API key/);

    const failingFetch = (async () => ({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      text: async () => 'bad key',
      json: async () => ({}),
    })) as unknown as typeof fetch;

    const failDir = makeTempDir();
    const failLog = path.join(failDir, 'logs', 'questions-ai.jsonl');
    await expect(
      generateAndAppend({
        packSlug: 'lt-temp',
        category: 'geografija',
        count: 1,
        packPath: path.join(failDir, 'lt-temp.json'),
        apiKey: 'test-key',
        fetchImpl: failingFetch,
        logPath: failLog,
      }),
    ).rejects.toThrow(/HTTP 401/);

    const failRecord = JSON.parse(readFileSync(failLog, 'utf8').trim()) as LogRecord;
    expect(failRecord.error).toContain('HTTP 401');
    expect(failRecord.replyText).toBeNull();
    expect(failRecord.packQuestionCount).toBeNull();
  });
});

describe('chat request timeout (B024)', () => {
  it('passes a 120 s AbortSignal timeout on the chat request', async () => {
    const dir = makeTempDir();
    const signals: Array<AbortSignal | null | undefined> = [];
    const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
      signals.push(init?.signal);
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({ choices: [{ message: { content: '[]' } }] }),
        text: async () => '',
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    try {
      await generateAndAppend({
        packSlug: 'lt-temp',
        category: 'geografija',
        count: 1,
        packPath: path.join(dir, 'lt-temp.json'),
        apiKey: 'test-key',
        fetchImpl,
        logPath: path.join(dir, 'logs', 'questions-ai.jsonl'),
      });
      expect(timeoutSpy).toHaveBeenCalledWith(120_000);
    } finally {
      timeoutSpy.mockRestore();
    }
    expect(signals).toHaveLength(1);
    expect(signals[0]).toBeInstanceOf(AbortSignal);
  });
});

describe('writePackAtomic (B026)', () => {
  it('writes through a .tmp sibling and leaves no temp file behind', () => {
    const dir = makeTempDir();
    const target = path.join(dir, 'pack.json');
    writeFileSync(target, 'old', 'utf8');

    writePackAtomic(target, 'new content\n');

    expect(readFileSync(target, 'utf8')).toBe('new content\n');
    expect(existsSync(`${target}.tmp`)).toBe(false);
  });

  it('leaves the existing pack untouched when the temporary write fails', () => {
    const dir = makeTempDir();
    const target = path.join(dir, 'pack.json');
    writeFileSync(target, 'old', 'utf8');
    mkdirSync(`${target}.tmp`);

    expect(() => writePackAtomic(target, 'new content\n')).toThrow();
    expect(readFileSync(target, 'utf8')).toBe('old');
  });

  it('removes the temp file when the rename itself fails (B051)', () => {
    const dir = makeTempDir();
    const target = path.join(dir, 'pack.json');
    // A directory at the destination path makes the rename throw after the write.
    mkdirSync(target);
    writeFileSync(path.join(target, 'keep'), 'x');

    expect(() => writePackAtomic(target, 'new content\n')).toThrow();
    expect(existsSync(`${target}.tmp`)).toBe(false);
  });
});

describe('AI call log and usage cost', () => {
  const cannedQuestion = generatedQuestion({
    id: 'geografija-301',
    prompt: 'Kuri upė teka pro Kauną?',
  });

  function replyFetch(payload: unknown, calls: Array<{ url: string; body: string }> = []) {
    return (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: String(init?.body ?? '') });
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => payload,
        text: async () => '',
      } as unknown as Response;
    }) as unknown as typeof fetch;
  }

  it('writes one JSONL line with messages, replyText, usage and cost and never the API key', async () => {
    const dir = makeTempDir();
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');
    const content = `\`\`\`json\n${JSON.stringify([cannedQuestion])}\n\`\`\``;
    const apiKey = 'sk-or-v1-super-secret-test-key';
    const calls: Array<{ url: string; body: string }> = [];

    const result = await generateAndAppend({
      packSlug: 'lt-temp',
      category: 'geografija',
      count: 1,
      type: 'multiple_choice',
      difficulty: 'easy',
      packPath: path.join(dir, 'lt-temp.json'),
      apiKey,
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'test-model',
      logPath,
      fetchImpl: replyFetch(
        {
          choices: [{ message: { content } }],
          usage: { prompt_tokens: 120, completion_tokens: 45, total_tokens: 165, cost: 0.00042 },
        },
        calls,
      ),
    });

    expect(result.kept).toBe(1);
    expect(existsSync(logPath)).toBe(true);

    const raw = readFileSync(logPath, 'utf8');
    const lines = raw.trim().split(/\r?\n/);
    expect(lines).toHaveLength(1);
    expect(raw).not.toContain(apiKey);
    expect(raw).not.toContain('sk-or-');
    expect(raw.toLowerCase()).not.toContain('authorization');
    expect(raw.toLowerCase()).not.toContain('bearer');

    const record = JSON.parse(lines[0]!) as LogRecord;
    expect(new Date(record.timestamp).toISOString()).toBe(record.timestamp);
    expect(record.baseUrl).toBe('https://openrouter.ai/api/v1');
    expect(record.model).toBe('test-model');
    expect(record.pack).toBe('lt-temp');
    expect(record.category).toBe('geografija');
    expect(record.requested).toEqual({ count: 1, type: 'multiple_choice', difficulty: 'easy' });
    expect(typeof record.durationMs).toBe('number');
    expect(record.durationMs).toBeGreaterThanOrEqual(0);
    expect(record.messages.system).toContain('Lithuanian tone and style rules');
    expect(record.messages.system).toContain('"$defs"');
    expect(record.messages.user).toContain('Exactly 1 question');
    expect(record.replyText).toBe(content);
    expect(record.usage).toEqual({
      prompt_tokens: 120,
      completion_tokens: 45,
      total_tokens: 165,
      cost: 0.00042,
    });
    expect(record.kept).toBe(1);
    expect(record.dropped).toBe(0);
    expect(record.drops).toEqual([]);
    expect(record.packQuestionCount).toBe(1);
    expect(record.error).toBeNull();

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    const body = JSON.parse(calls[0]!.body) as Record<string, unknown>;
    expect(body.usage).toEqual({ include: true });
    expect(body.messages).toEqual([
      { role: 'system', content: record.messages.system },
      { role: 'user', content: record.messages.user },
    ]);
  });

  it('sums the usage cost across two log lines', () => {
    const dir = makeTempDir();
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');
    expect(readCumulativeCost(logPath)).toBe(0);

    appendLog(
      buildLogRecord({
        timestamp: '2026-01-01T00:00:00.000Z',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'test-model',
        pack: 'lt-temp',
        category: 'geografija',
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 0.0012 },
      }),
      logPath,
    );
    appendLog(
      buildLogRecord({
        timestamp: '2026-01-01T00:01:00.000Z',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'test-model',
        pack: 'lt-temp',
        category: 'geografija',
        usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30, cost: 0.0034 },
      }),
      logPath,
    );

    expect(readCumulativeCost(logPath)).toBeCloseTo(0.0046, 10);
    expect(readFileSync(logPath, 'utf8').trim().split(/\r?\n/)).toHaveLength(2);
  });

  it('formats the token and cost summary and falls back to unknown cost', () => {
    expect(
      formatUsageSummary({ prompt_tokens: 120, completion_tokens: 45, total_tokens: 165, cost: 0.0004 }),
    ).toBe('tokens: 120 in / 45 out, cost: $0.0004');
    expect(
      formatUsageSummary({ prompt_tokens: 10, completion_tokens: 2, total_tokens: 12, cost: null }),
    ).toBe('tokens: 10 in / 2 out, cost: unknown');
    expect(formatUsageSummary(null)).toBe('tokens: 0 in / 0 out, cost: unknown');

    const record = buildLogRecord({
      timestamp: '2026-01-01T00:00:00.000Z',
      baseUrl: 'http://localhost:9/v1',
      model: 'test-model',
      pack: 'lt-temp',
      category: 'geografija',
      requested: { count: 2, type: null, difficulty: 'medium' },
      messages: { system: 'sys', user: 'usr' },
      dropped: [{ index: 1, id: 'geografija-002', reason: 'duplicate id "x"' }],
      kept: 0,
      error: 'boom',
    });
    expect(record.dropped).toBe(1);
    expect(record.drops).toEqual([{ index: 1, reason: 'duplicate id "x"' }]);
    expect(record.packQuestionCount).toBeNull();
    expect(record.usage).toBeNull();
    expect(record.replyText).toBeNull();
    expect(record.error).toBe('boom');
  });

  it('asks OpenRouter for usage cost but leaves other base URLs alone', async () => {
    async function bodyFor(baseUrl: string) {
      const dir = makeTempDir();
      const calls: Array<{ url: string; body: string }> = [];
      const fetchImpl = replyFetch({ choices: [{ message: { content: '[]' } }] }, calls);
      await generateAndAppend({
        packSlug: 'lt-temp',
        category: 'geografija',
        count: 1,
        packPath: path.join(dir, 'lt-temp.json'),
        apiKey: 'test-key',
        baseUrl,
        logPath: path.join(dir, 'logs', 'questions-ai.jsonl'),
        fetchImpl,
      });
      return JSON.parse(calls[0]!.body) as Record<string, unknown>;
    }

    const openRouterBody = await bodyFor('https://openrouter.ai/api/v1');
    expect(openRouterBody.usage).toEqual({ include: true });

    const localBody = await bodyFor('http://localhost:9/v1');
    expect(localBody.usage).toBeUndefined();

    expect(isOpenRouterBaseUrl('https://openrouter.ai/api/v1')).toBe(true);
    expect(isOpenRouterBaseUrl('http://localhost:9/v1')).toBe(false);
  });

  it('logs an error line and returns a non-zero code from runAi when the fetch fails', async () => {
    const dir = makeTempDir();
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');
    const failingFetch = (async () => {
      throw new Error('network is down');
    }) as unknown as typeof fetch;

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const code = await runAi(
        ['--pack', 'lt-logtest', '--category', 'geografija', '--count', '1'],
        {
          env: {
            LLM_API_KEY: 'sk-or-v1-secret-test-key',
            LLM_BASE_URL: 'https://openrouter.ai/api/v1',
            LLM_MODEL: 'test-model',
          },
          fetchImpl: failingFetch,
          logPath,
        },
      );

      expect(code).toBe(1);
      const errorOutput = errorSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(errorOutput).toContain('questions:ai failed: network is down');
      expect(errorOutput).not.toContain('sk-or-');

      const logOutput = logSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(logOutput).toContain('tokens: 0 in / 0 out, cost: unknown');
      expect(logOutput).toContain(`log: ${logPath}`);
      expect(logOutput).toContain('logged cost so far: $0.0000');
    } finally {
      logSpy.mockRestore();
      errorSpy.mockRestore();
    }

    const raw = readFileSync(logPath, 'utf8');
    const lines = raw.trim().split(/\r?\n/);
    expect(lines).toHaveLength(1);
    expect(raw).not.toContain('sk-or-');
    expect(raw.toLowerCase()).not.toContain('authorization');

    const record = JSON.parse(lines[0]!) as LogRecord;
    expect(record.error).toBe('network is down');
    expect(record.replyText).toBeNull();
    expect(record.usage).toBeNull();
    expect(record.kept).toBe(0);
    expect(record.dropped).toBe(0);
    expect(record.packQuestionCount).toBeNull();
    expect(record.messages.user).toContain('Exactly 1 question');
  });
});

describe('generateAndAppend input guards', () => {
  function recordingFetch() {
    const calls: string[] = [];
    const impl = (async (url: string | URL | Request) => {
      calls.push(String(url));
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({ choices: [{ message: { content: '[]' } }] }),
        text: async () => '',
      } as unknown as Response;
    }) as unknown as typeof fetch;
    return { calls, impl };
  }

  it('rejects a pack that escapes data/questions/ before any request', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'lt-temp.json');
    const { calls, impl } = recordingFetch();

    await expect(
      generateAndAppend({
        packSlug: '../lt-basics',
        category: 'geografija',
        count: 1,
        packPath,
        apiKey: 'test-key',
        fetchImpl: impl,
      }),
    ).rejects.toThrow(/--pack must be a slug such as lt-basics, got "\.\.\/lt-basics"/);

    expect(calls).toHaveLength(0);
    expect(existsSync(packPath)).toBe(false);
  });

  it('rejects a pack name ending in .json and names the slug form', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'lt-temp.json');
    const { calls, impl } = recordingFetch();

    await expect(
      generateAndAppend({
        packSlug: 'lt-basics.json',
        category: 'geografija',
        count: 1,
        packPath,
        apiKey: 'test-key',
        fetchImpl: impl,
      }),
    ).rejects.toThrow(/--pack must be a slug such as lt-basics, got "lt-basics\.json" \(drop the \.json extension\)/);

    expect(calls).toHaveLength(0);
    expect(existsSync(packPath)).toBe(false);
  });

  it('rejects a category that is not a slug before any request', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'lt-temp.json');
    const { calls, impl } = recordingFetch();

    for (const category of ['../geografija', 'Geografija', 'geografija.json', '']) {
      await expect(
        generateAndAppend({
          packSlug: 'lt-temp',
          category,
          count: 1,
          packPath,
          apiKey: 'test-key',
          fetchImpl: impl,
        }),
      ).rejects.toThrow(/--category must be a slug such as geografija/);
    }

    expect(calls).toHaveLength(0);
    expect(existsSync(packPath)).toBe(false);
  });

  it('rejects a count outside 1..50 and an unknown type or difficulty before any request (B049)', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'lt-temp.json');
    const { calls, impl } = recordingFetch();
    const base = { packSlug: 'lt-temp', category: 'geografija', packPath, apiKey: 'test-key', fetchImpl: impl };

    await expect(generateAndAppend({ ...base, count: 0 })).rejects.toThrow(
      /--count must be a positive integer, got "0"/,
    );
    await expect(generateAndAppend({ ...base, count: 51 })).rejects.toThrow(
      /--count must be at most 50, got "51"/,
    );
    await expect(generateAndAppend({ ...base, count: 1, type: 'crossword' })).rejects.toThrow(
      /--type must be one of: multiple_choice, true_false, fibbage, image, audio, got "crossword"/,
    );
    await expect(generateAndAppend({ ...base, count: 1, difficulty: 'hrad' })).rejects.toThrow(
      /--difficulty must be one of: easy, medium, hard, got "hrad"/,
    );

    expect(calls).toHaveLength(0);
    expect(existsSync(packPath)).toBe(false);
  });
});

describe('resolveLlmConfig (B022)', () => {
  it('uses the documented defaults and the OPENROUTER_API_KEY fallback', () => {
    expect(resolveLlmConfig({})).toEqual({
      apiKey: '',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'deepseek/deepseek-v4.1-flash-1214',
    });
    expect(resolveLlmConfig({ OPENROUTER_API_KEY: 'or-key' })).toEqual({
      apiKey: 'or-key',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'deepseek/deepseek-v4.1-flash-1214',
    });
    expect(
      resolveLlmConfig({ LLM_API_KEY: 'llm-key', OPENROUTER_API_KEY: 'or-key' }).apiKey,
    ).toBe('llm-key');
  });
});

describe('deriveLabel (B029)', () => {
  it('capitalises a single-word slug and documents --label for multi-word ones', () => {
    expect(deriveLabel('gamta')).toBe('Gamta');
    expect(USAGE).toContain('--label');
    expect(USAGE).toContain('single-word slug');
  });
});

describe('parseEnvFile', () => {
  it('reads key=value pairs and ignores comments and blank lines', () => {
    const parsed = parseEnvFile(
      ['# comment', '', 'LLM_API_KEY=secret', 'LLM_MODEL="deepseek/deepseek-v4.1-flash-1214"', 'export LLM_BASE_URL=http://localhost:8080/v1'].join('\n'),
    );
    expect(parsed).toEqual({
      LLM_API_KEY: 'secret',
      LLM_MODEL: 'deepseek/deepseek-v4.1-flash-1214',
      LLM_BASE_URL: 'http://localhost:8080/v1',
    });
  });
});

describe('questions CLI argument handling', () => {
  // An empty key in the environment stops loadEnvFile from reading a host .env and makes any
  // accidental request fail locally instead of reaching the API.
  const offlineEnv = { ...process.env, LLM_API_KEY: '', OPENROUTER_API_KEY: '' };
  const script = path.join(projectRoot, 'scripts', 'questions.mjs');

  function runCli(args: string[]) {
    return spawnSync(process.execPath, [script, ...args], {
      cwd: projectRoot,
      encoding: 'utf8',
      env: offlineEnv,
    });
  }

  it('fails with a usage error when a flag has no value', () => {
    const result = runCli(['ai', '--pack', 'lt-basics', '--category', 'geografija', '--count']);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('questions:ai needs a value for: --count');
    expect(result.stdout).not.toContain('kept');
  });

  it('treats a bare --pack or --category as missing instead of the slug "true"', () => {
    const packOnly = runCli(['ai', '--pack']);
    expect(packOnly.status).not.toBe(0);
    expect(packOnly.stderr).toContain('--pack, --category, --count');

    const categoryOnly = runCli(['ai', '--pack', 'lt-temp', '--category', '--count', '1']);
    expect(categoryOnly.status).not.toBe(0);
    expect(categoryOnly.stderr).toContain('questions:ai needs a value for: --category');
  });

  it('prints usage and exits 0 for --help without the required flags', () => {
    const result = runCli(['ai', '--help']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Usage:');
  });

  it('honours --help for questions:check and exits 0 (B028)', () => {
    const result = runCli(['check', '--help']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Usage:');
    expect(result.stderr).not.toContain('needs a pack path');

    // B052: as in `questions:ai`, --help wins over the listed packs: usage, no validation.
    const withPack = runCli(['check', 'tests/fixtures/questions/lt-basics.json', '--help']);
    expect(withPack.status).toBe(0);
    expect(withPack.stdout).toContain('Usage:');
    expect(withPack.stdout).not.toContain('valid (');
    expect(withPack.stderr).not.toContain('invalid');
  });

  it('caps --count at 50 and rejects unknown --type/--difficulty values (B025)', () => {
    const tooMany = runCli(['ai', '--pack', 'lt-temp', '--category', 'geografija', '--count', '51']);
    expect(tooMany.status).not.toBe(0);
    expect(tooMany.stderr).toContain('--count must be at most 50');

    const badType = runCli([
      'ai', '--pack', 'lt-temp', '--category', 'geografija', '--count', '1', '--type', 'crossword',
    ]);
    expect(badType.status).not.toBe(0);
    expect(badType.stderr).toContain('--type must be one of: multiple_choice, true_false, fibbage, image, audio');

    const badDifficulty = runCli([
      'ai', '--pack', 'lt-temp', '--category', 'geografija', '--count', '1', '--difficulty', 'hrad',
    ]);
    expect(badDifficulty.status).not.toBe(0);
    expect(badDifficulty.stderr).toContain('--difficulty must be one of: easy, medium, hard');

    // The boundary value is accepted and only stops at the missing API key offline.
    const atCap = runCli(['ai', '--pack', 'lt-temp', '--category', 'geografija', '--count', '50']);
    expect(atCap.stderr).not.toContain('--count must be at most');
    expect(atCap.stderr).toContain('needs an API key');
  });
});

describe('questions:ai kept-zero output (B023)', () => {
  it('prints nothing written when no candidate survives', async () => {
    const dir = makeTempDir();
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');
    const invalid = generatedQuestion({ answers: ['Nope'] });
    const fetchImpl = (async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({
        choices: [{ message: { content: JSON.stringify([invalid]) } }],
      }),
      text: async () => '',
    })) as unknown as typeof fetch;

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const code = await runAi(
        ['--pack', 'lt-s15-kept-zero', '--category', 'geografija', '--count', '1'],
        {
          env: {
            LLM_API_KEY: 'test-key',
            LLM_BASE_URL: 'http://localhost:9/v1',
            LLM_MODEL: 'test-model',
          },
          fetchImpl,
          logPath,
        },
      );
      expect(code).toBe(0);
      const output = logSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(output).toContain('kept 0, dropped 1 (nothing written)');
      expect(output).not.toContain('->');
    } finally {
      logSpy.mockRestore();
    }
    expect(existsSync(path.join(projectRoot, 'data', 'questions', 'lt-s15-kept-zero.json'))).toBe(false);
  });
});

describe('questions:ai --label (B053)', () => {
  it('passes --label through to the prompt and the log record', async () => {
    const dir = makeTempDir();
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');
    const fetchImpl = (async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({ choices: [{ message: { content: '[]' } }] }),
      text: async () => '',
    })) as unknown as typeof fetch;

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const code = await runAi(
        [
          '--pack',
          'lt-s15-label',
          '--category',
          'geografija',
          '--count',
          '1',
          '--label',
          'Geografija ir gamta',
        ],
        {
          env: {
            LLM_API_KEY: 'test-key',
            LLM_BASE_URL: 'http://localhost:9/v1',
            LLM_MODEL: 'test-model',
          },
          fetchImpl,
          logPath,
        },
      );
      expect(code).toBe(0);
    } finally {
      logSpy.mockRestore();
    }

    const record = JSON.parse(readFileSync(logPath, 'utf8').trim()) as LogRecord;
    expect(record.messages.user).toContain('(label: "Geografija ir gamta")');
    expect(
      existsSync(path.join(projectRoot, 'data', 'questions', 'lt-s15-label.json')),
    ).toBe(false);
  });
});

describe('.env.example template', () => {
  it('lists the three variables with empty values', () => {
    const parsed = parseEnvFile(readFileSync(path.join(projectRoot, '.env.example'), 'utf8'));
    expect(parsed).toEqual({ LLM_API_KEY: '', LLM_BASE_URL: '', LLM_MODEL: '' });
  });

  it('is re-included by a negation line right after .env.* in .gitignore', () => {
    const lines = readFileSync(path.join(projectRoot, '.gitignore'), 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim());
    const envGlob = lines.indexOf('.env.*');
    expect(envGlob).toBeGreaterThanOrEqual(0);
    expect(lines[envGlob + 1]).toBe('!.env.example');
  });
});

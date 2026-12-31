import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  COMMONS_API_URL,
  COMMONS_USER_AGENT,
  USAGE,
  appendLog,
  assembleImageQuestion,
  buildCommonsSearchUrl,
  buildImagePrompt,
  buildLogRecord,
  checkBudget,
  generateImageQuestions,
  imageCandidateProblems,
  imageQuestionProblems,
  isAllowedImageUrl,
  mergePack,
  parseCommonsSearch,
  parseRetryAfter,
  readCumulativeCost,
  runImage,
  stripHtml,
  validatePack,
  type CommonsImageEntry,
  type QuestionPackFile,
  type QuestionRecord,
} from '../scripts/questions.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const schema = JSON.parse(
  readFileSync(path.join(projectRoot, 'schemas/question-pack.v1.schema.json'), 'utf8'),
) as Record<string, unknown>;

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'kvizeris-image-'));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

const THUMB =
  'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a0/Vilnius.jpg/1280px-Vilnius.jpg';
const DESCRIPTION_URL = 'https://commons.wikimedia.org/wiki/File:Vilnius.jpg';

function commonsEntry(overrides: Partial<CommonsImageEntry> = {}): CommonsImageEntry {
  return {
    title: 'File:Vilnius.jpg',
    image: THUMB,
    descriptionUrl: DESCRIPTION_URL,
    artist: 'Brian Toward (Wikimedia Commons)',
    license: 'CC BY-SA 4.0',
    ...overrides,
  };
}

function commonsPage({
  title = 'File:Vilnius.jpg',
  thumburl = THUMB,
  descriptionurl = DESCRIPTION_URL,
  license = 'CC BY-SA 4.0',
  artist = '<a href="https://commons.wikimedia.org/wiki/User:Brian">Brian Toward</a> (Wikimedia Commons)',
  index = 0,
} = {}) {
  return {
    title,
    index,
    imageinfo: [
      {
        thumburl,
        descriptionurl,
        extmetadata: {
          LicenseShortName: { value: license },
          Artist: { value: artist },
        },
      },
    ],
  };
}

function commonsPayload(pages: unknown[]): unknown {
  return { query: { pages } };
}

function classicQuestion(overrides: Partial<QuestionRecord> = {}): QuestionRecord {
  return {
    id: 'geografija-701',
    category: 'geografija',
    difficulty: 'easy',
    type: 'image',
    prompt: 'Kuris Lietuvos miestas matomas nuotraukoje?',
    answers: ['Vilnius'],
    choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
    media: {
      image: THUMB,
      alt: 'Vilniaus senamiesčio panorama su Gedimino pilimi',
    },
    source: {
      text: 'Brian Toward (Wikimedia Commons)',
      url: DESCRIPTION_URL,
      license: 'CC BY-SA 4.0',
    },
    ...overrides,
  };
}

function fibbageQuestion(overrides: Partial<QuestionRecord> = {}): QuestionRecord {
  return {
    id: 'geografija-711',
    category: 'geografija',
    difficulty: 'medium',
    type: 'fibbage',
    prompt: 'Šiame mieste gyvena ___ tūkstančių žmonių.',
    answers: ['580', 'apie 580'],
    media: {
      image: THUMB,
      alt: 'Vilniaus senamiestis iš paukščių skrydžio',
    },
    source: {
      text: 'Brian Toward (Wikimedia Commons)',
      url: DESCRIPTION_URL,
      license: 'CC BY-SA 4.0',
    },
    ...overrides,
  };
}

/** Fake fetch that routes Commons and chat requests to canned handlers and records calls. */
function makeFetch(handlers: {
  commons: (url: string, init?: RequestInit) => Promise<unknown> | unknown;
  chat: (body: Record<string, unknown>) => Promise<unknown> | unknown;
}) {
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body: string }> =
    [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = String(init?.body ?? '');
    calls.push({ url: target, method: init?.method ?? 'GET', headers, body });
    if (target.startsWith(COMMONS_API_URL)) {
      const payload = await handlers.commons(target, init);
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => payload,
        text: async () => '',
      } as unknown as Response;
    }
    const payload = await handlers.chat(JSON.parse(body) as Record<string, unknown>);
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => payload,
      text: async () => '',
    } as unknown as Response;
  }) as unknown as typeof fetch;
  return { impl, calls };
}

function chatReply(question: unknown, usage: Record<string, unknown> | null = null) {
  return {
    choices: [{ message: { content: `\`\`\`json\n${JSON.stringify([question])}\n\`\`\`` } }],
    ...(usage ? { usage } : {}),
  };
}

describe('Commons query and metadata', () => {
  it('builds the bitmap namespace-6 search URL with a 1280 px thumbnail request', () => {
    const url = new URL(buildCommonsSearchUrl('Geografija', { limit: 7 }));
    expect(url.origin + url.pathname).toBe(COMMONS_API_URL);
    expect(url.searchParams.get('action')).toBe('query');
    expect(url.searchParams.get('generator')).toBe('search');
    expect(url.searchParams.get('gsrnamespace')).toBe('6');
    expect(url.searchParams.get('gsrsearch')).toBe('filetype:bitmap Geografija');
    expect(url.searchParams.get('gsrlimit')).toBe('7');
    expect(url.searchParams.get('prop')).toBe('imageinfo');
    expect(url.searchParams.get('iiprop')).toBe('url|extmetadata');
    expect(url.searchParams.get('iiurlwidth')).toBe('1280');
  });

  it('maps extmetadata to source fields and the 1280 px thumburl to the image', () => {
    const [entry] = parseCommonsSearch(commonsPayload([commonsPage()]));
    expect(entry).toEqual({
      title: 'File:Vilnius.jpg',
      image: THUMB,
      descriptionUrl: DESCRIPTION_URL,
      artist: 'Brian Toward (Wikimedia Commons)',
      license: 'CC BY-SA 4.0',
    });
  });

  it('reads the formatversion=1 pages object and orders by search index', () => {
    const payload = {
      query: {
        pages: {
          2: commonsPage({ title: 'File:Second.jpg', index: 2, thumburl: `${THUMB}?2` }),
          1: commonsPage({ title: 'File:First.jpg', index: 1, thumburl: `${THUMB}?1` }),
        },
      },
    };
    const entries = parseCommonsSearch(payload);
    expect(entries.map((entry) => entry.title)).toEqual(['File:First.jpg', 'File:Second.jpg']);
  });

  it('strips HTML and entities from the Artist field', () => {
    expect(stripHtml('<a href="x">Brian&nbsp;Toward</a> &amp; co')).toBe('Brian Toward & co');
    expect(stripHtml(null)).toBe('');
  });

  it('only accepts https URLs on the Commons and upload hosts', () => {
    expect(isAllowedImageUrl(THUMB)).toBe(true);
    expect(isAllowedImageUrl(DESCRIPTION_URL)).toBe(true);
    expect(isAllowedImageUrl('http://upload.wikimedia.org/x.jpg')).toBe(false);
    expect(isAllowedImageUrl('https://example.com/x.jpg')).toBe(false);
    expect(isAllowedImageUrl('not a url')).toBe(false);
  });

  it('reports why a Commons entry is unusable', () => {
    expect(imageCandidateProblems(commonsEntry())).toEqual([]);
    const broken = commonsEntry({
      image: 'http://upload.wikimedia.org/x.jpg',
      descriptionUrl: 'https://evil.example/File:X.jpg',
      license: '',
      artist: '',
    });
    const problems = imageCandidateProblems(broken).join('\n');
    expect(problems).toContain('media.image');
    expect(problems).toContain('source.url');
    expect(problems).toContain('source.license');
    expect(problems).toContain('source.text');
  });

  it('honours Retry-After seconds, HTTP dates and falls back to 1 s', () => {
    expect(parseRetryAfter('2')).toBe(2000);
    expect(parseRetryAfter('')).toBe(1000);
    expect(parseRetryAfter(null)).toBe(1000);
    expect(parseRetryAfter('Thu, 01 Jan 2026 00:00:05 GMT', Date.UTC(2026, 0, 1, 0, 0, 0))).toBe(5000);
  });
});

describe('image question assembly', () => {
  it('assembles a classic image question that passes validatePack', () => {
    const question = assembleImageQuestion(
      {
        id: 'geografija-701',
        difficulty: 'easy',
        prompt: 'Kuris Lietuvos miestas matomas nuotraukoje?',
        answers: ['Vilnius'],
        choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
        media: { image: 'https://evil.example/x.jpg', alt: 'Vilniaus senamiesčio panorama' },
      },
      { image: commonsEntry(), category: 'geografija', difficulty: 'easy', mode: 'classic' },
    );

    expect(question.type).toBe('image');
    expect(question.media).toEqual({
      image: THUMB,
      alt: 'Vilniaus senamiesčio panorama',
    });
    expect(question.source).toEqual({
      text: 'Brian Toward (Wikimedia Commons)',
      url: DESCRIPTION_URL,
      license: 'CC BY-SA 4.0',
    });
    expect(imageQuestionProblems(question, { mode: 'classic' })).toEqual([]);

    const pack = mergePack(null, { slug: 'img-test', category: 'geografija', questions: [question] });
    expect(validatePack(pack, schema)).toEqual({ ok: true, problems: [] });
  });

  it('assembles a fibbage image question without choices that passes validatePack', () => {
    const question = assembleImageQuestion(
      {
        id: 'geografija-711',
        difficulty: 'medium',
        prompt: 'Šiame mieste gyvena ___ tūkstančių žmonių.',
        answers: ['580', 'apie 580'],
        choices: ['580', '300', '900'],
        media: { alt: 'Vilniaus senamiestis iš paukščių skrydžio' },
      },
      { image: commonsEntry(), category: 'geografija', difficulty: null, mode: 'fibbage' },
    );

    expect(question.type).toBe('fibbage');
    expect(question.difficulty).toBe('medium');
    expect('choices' in question).toBe(false);
    expect(question.answers).toEqual(['580', 'apie 580']);
    expect(imageQuestionProblems(question, { mode: 'fibbage' })).toEqual([]);

    const pack = mergePack(null, { slug: 'img-test', category: 'geografija', questions: [question] });
    expect(validatePack(pack, schema)).toEqual({ ok: true, problems: [] });
  });

  it('rejects classic questions without 4 choices or with answers[0] outside them', () => {
    const tooFew = imageQuestionProblems(
      classicQuestion({ choices: ['Vilnius', 'Kaunas'] }),
      { mode: 'classic' },
    ).join('\n');
    expect(tooFew).toContain('exactly 4 choices');

    const notInChoices = imageQuestionProblems(
      classicQuestion({ answers: ['Ryga'], choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'] }),
      { mode: 'classic' },
    ).join('\n');
    expect(notInChoices).toContain('is not one of the choices');
  });

  it('rejects fibbage questions with the wrong blank count, answer count or choices', () => {
    expect(
      imageQuestionProblems(fibbageQuestion({ prompt: 'Vilniuje yra ___ ir ___ bokštai.', answers: ['2'] }), {
        mode: 'fibbage',
      }).join('\n'),
    ).toContain('exactly one "___"');

    expect(
      imageQuestionProblems(fibbageQuestion({ answers: ['a', 'b', 'c', 'd'] }), { mode: 'fibbage' }).join('\n'),
    ).toContain('1 to 3 accepted answers');

    expect(
      imageQuestionProblems(fibbageQuestion({ choices: ['a', 'b'] }), { mode: 'fibbage' }).join('\n'),
    ).toContain('must not have choices');
  });

  it('rejects a non-Commons image URL and an empty alt', () => {
    const problems = imageQuestionProblems(
      classicQuestion({
        media: { image: 'https://example.com/x.jpg', alt: '' },
      }),
      { mode: 'classic' },
    ).join('\n');
    expect(problems).toContain('media.image: URL must be https on commons.wikimedia.org');
    expect(problems).toContain('media.alt');
  });

  it('builds a prompt that fixes the image, attribution and mode rules', () => {
    const classic = buildImagePrompt({
      schema,
      category: 'geografija',
      mode: 'classic',
      difficulty: 'easy',
      image: commonsEntry(),
      pack: 'img-test',
    });
    expect(classic.system).toContain(THUMB);
    expect(classic.system).toContain('Brian Toward (Wikimedia Commons)');
    expect(classic.system).toContain('CC BY-SA 4.0');
    expect(classic.system).toContain('exactly 4 choices');
    expect(classic.system).toContain('Lithuanian tone and style rules');
    expect(classic.user).toContain('Type: image');

    const fibbage = buildImagePrompt({
      schema,
      category: 'geografija',
      mode: 'fibbage',
      image: commonsEntry(),
    });
    expect(fibbage.system).toContain('exactly one ___');
    expect(fibbage.user).toContain('Type: fibbage');
  });
});

describe('checkBudget (D043)', () => {
  it('allows a call while the logged cost is under the cap and stops at or over it', () => {
    expect(checkBudget({ cumulativeCost: 0.5, budget: 2 }).allowed).toBe(true);
    expect(checkBudget({ cumulativeCost: 1.9999, budget: 2 }).allowed).toBe(true);

    const atCap = checkBudget({ cumulativeCost: 2, budget: 2 });
    expect(atCap.allowed).toBe(false);
    expect(atCap.message).toContain('budget cap reached (D043)');
    expect(atCap.message).toContain('$2.0000 of $2.00');
    expect(atCap.remaining).toBe(0);

    const overCap = checkBudget({ cumulativeCost: 2.5, budget: 2 });
    expect(overCap.allowed).toBe(false);

    expect(checkBudget({ cumulativeCost: 1.9, budget: 2, reserve: 0.2 }).allowed).toBe(false);
  });
});

describe('generateImageQuestions with fake fetch', () => {
  it('writes a classic image question with attribution and the 1280 px thumb', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'img-temp.json');
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');

    const { impl, calls } = makeFetch({
      commons: () => commonsPayload([commonsPage()]),
      chat: () =>
        chatReply(
          {
            id: 'geografija-701',
            difficulty: 'easy',
            prompt: 'Kuris Lietuvos miestas matomas nuotraukoje?',
            answers: ['Vilnius'],
            choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
            media: { alt: 'Vilniaus senamiesčio panorama su Gedimino pilimi' },
          },
          { prompt_tokens: 120, completion_tokens: 45, total_tokens: 165, cost: 0.00042 },
        ),
    });

    const result = await generateImageQuestions({
      packSlug: 'img-temp',
      category: 'geografija',
      categoryLabel: 'Geografija',
      count: 1,
      mode: 'classic',
      difficulty: 'easy',
      packPath,
      schema,
      apiKey: 'test-key',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'test-model',
      fetchImpl: impl,
      logPath,
    });

    expect(result.kept).toBe(1);
    expect(result.dropped).toEqual([]);
    expect(result.budgetMessage).toBeNull();
    expect(result.calls).toHaveLength(1);
    expect(result.calls[0]!.usage?.cost).toBe(0.00042);
    expect(calls).toHaveLength(2);

    const commonsCall = calls[0]!;
    const commonsUrl = new URL(commonsCall.url);
    expect(commonsUrl.searchParams.get('gsrnamespace')).toBe('6');
    expect(commonsUrl.searchParams.get('gsrsearch')).toBe('filetype:bitmap Geografija');
    expect(commonsUrl.searchParams.get('iiprop')).toBe('url|extmetadata');
    expect(commonsUrl.searchParams.get('iiurlwidth')).toBe('1280');
    expect(commonsCall.headers['user-agent']).toBe(COMMONS_USER_AGENT);

    const chatBody = JSON.parse(calls[1]!.body) as Record<string, unknown>;
    expect(calls[1]!.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(chatBody.usage).toEqual({ include: true });

    const written = JSON.parse(readFileSync(packPath, 'utf8')) as QuestionPackFile;
    expect(written.questions).toHaveLength(1);
    const question = written.questions[0]!;
    expect(question.type).toBe('image');
    expect(question.media).toEqual({
      image: THUMB,
      alt: 'Vilniaus senamiesčio panorama su Gedimino pilimi',
    });
    expect(question.source).toEqual({
      text: 'Brian Toward (Wikimedia Commons)',
      url: DESCRIPTION_URL,
      license: 'CC BY-SA 4.0',
    });
    expect(validatePack(written, schema)).toEqual({ ok: true, problems: [] });
    expect(existsSync(`${packPath}.tmp`)).toBe(false);

    const logged = readFileSync(logPath, 'utf8').trim().split(/\r?\n/);
    expect(logged).toHaveLength(1);
    const record = JSON.parse(logged[0]!) as { kept: number; usage: { cost: number } };
    expect(record.kept).toBe(1);
    expect(record.usage.cost).toBe(0.00042);
    expect(readFileSync(logPath, 'utf8')).not.toContain('test-key');
  });

  it('writes a fibbage image question without choices', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'img-fibbage.json');
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');

    const { impl } = makeFetch({
      commons: () => commonsPayload([commonsPage()]),
      chat: () =>
        chatReply({
          id: 'geografija-711',
          difficulty: 'medium',
          prompt: 'Šiame mieste gyvena ___ tūkstančių žmonių.',
          answers: ['580', 'apie 580'],
          choices: ['580', '300', '900'],
          media: { alt: 'Vilniaus senamiestis iš paukščių skrydžio' },
        }),
    });

    const result = await generateImageQuestions({
      packSlug: 'img-fibbage',
      category: 'geografija',
      count: 1,
      mode: 'fibbage',
      difficulty: null,
      packPath,
      schema,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9/v1',
      model: 'test-model',
      fetchImpl: impl,
      logPath,
    });

    expect(result.kept).toBe(1);
    const written = JSON.parse(readFileSync(packPath, 'utf8')) as QuestionPackFile;
    const question = written.questions[0]!;
    expect(question.type).toBe('fibbage');
    expect('choices' in question).toBe(false);
    expect(question.media?.image).toBe(THUMB);
    expect(validatePack(written, schema)).toEqual({ ok: true, problems: [] });
  });

  it('drops duplicate ids and duplicate prompts with reasons', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'img-dupes.json');
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');
    writeFileSync(
      packPath,
      `${JSON.stringify(
        {
          schemaVersion: 1,
          pack: 'img-dupes',
          categories: { geografija: 'Geografija' },
          questions: [classicQuestion({ id: 'geografija-701' })],
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    const entries = [commonsPage({ index: 0 }), commonsPage({ title: 'File:Other.jpg', index: 1 })];
    const replies = [
      // Duplicate id of an existing question.
      {
        id: 'geografija-701',
        prompt: 'Kitas klausimas apie miestą?',
        answers: ['Vilnius'],
        choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
        media: { alt: 'Vilniaus panorama' },
      },
      // Duplicate prompt of an existing question (case-insensitive).
      {
        id: 'geografija-702',
        prompt: 'KURIS LIETUVOS MIESTAS MATOMAS NUOTRAUKOJE?',
        answers: ['Vilnius'],
        choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
        media: { alt: 'Vilniaus panorama' },
      },
    ];
    let replyIndex = 0;

    const { impl } = makeFetch({
      commons: () => commonsPayload(entries),
      chat: () => chatReply(replies[replyIndex++]),
    });

    const result = await generateImageQuestions({
      packSlug: 'img-dupes',
      category: 'geografija',
      count: 2,
      mode: 'classic',
      difficulty: 'easy',
      packPath,
      schema,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9/v1',
      model: 'test-model',
      fetchImpl: impl,
      logPath,
    });

    expect(result.kept).toBe(0);
    expect(result.dropped).toHaveLength(2);
    expect(result.dropped[0]!.reason).toContain('duplicate id "geografija-701"');
    expect(result.dropped[1]!.reason).toContain('prompt duplicates an existing question');

    // Nothing new was written, so the pack still holds the single original question.
    const written = JSON.parse(readFileSync(packPath, 'utf8')) as QuestionPackFile;
    expect(written.questions).toHaveLength(1);
  });

  it('stops before the chat call when the logged cost already meets the cap', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'img-budget.json');
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');
    appendLog(
      buildLogRecord({
        timestamp: '2026-01-01T00:00:00.000Z',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'test-model',
        pack: 'img-budget',
        category: 'geografija',
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 2.4 },
      }),
      logPath,
    );
    expect(readCumulativeCost(logPath)).toBeCloseTo(2.4, 10);

    const { impl, calls } = makeFetch({
      commons: () => commonsPayload([commonsPage()]),
      chat: () => chatReply({}),
    });

    const result = await generateImageQuestions({
      packSlug: 'img-budget',
      category: 'geografija',
      count: 1,
      packPath,
      schema,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9/v1',
      model: 'test-model',
      fetchImpl: impl,
      logPath,
      budget: 2.0,
    });

    expect(calls.filter((call) => call.url.endsWith('/chat/completions'))).toHaveLength(0);
    expect(result.kept).toBe(0);
    expect(result.budgetMessage).toContain('budget cap reached (D043)');
    expect(result.budgetMessage).toContain('$2.4000 of $2.00');
    expect(existsSync(packPath)).toBe(false);
  });

  it('stops between calls once a kept call pushes the logged cost over the cap', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'img-budget-mid.json');
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');

    const replies = [
      {
        id: 'geografija-701',
        prompt: 'Kuris Lietuvos miestas matomas nuotraukoje?',
        answers: ['Vilnius'],
        choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
        media: { alt: 'Vilniaus panorama' },
      },
      {
        id: 'geografija-702',
        prompt: 'Kuris pastatas matomas nuotraukoje?',
        answers: ['Gedimino pilis'],
        choices: ['Gedimino pilis', 'Kauno pilis', 'Trakų pilis', 'Medininkų pilis'],
        media: { alt: 'Gedimino pilis' },
      },
    ];
    let replyIndex = 0;

    const { impl, calls } = makeFetch({
      commons: () => commonsPayload([commonsPage(), commonsPage({ title: 'File:Other.jpg', index: 1 })]),
      chat: () =>
        chatReply(replies[replyIndex++], {
          prompt_tokens: 100,
          completion_tokens: 50,
          total_tokens: 150,
          cost: 0.6,
        }),
    });

    const result = await generateImageQuestions({
      packSlug: 'img-budget-mid',
      category: 'geografija',
      count: 2,
      difficulty: 'easy',
      packPath,
      schema,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9/v1',
      model: 'test-model',
      fetchImpl: impl,
      logPath,
      budget: 0.5,
    });

    expect(calls.filter((call) => call.url.endsWith('/chat/completions'))).toHaveLength(1);
    expect(result.kept).toBe(1);
    expect(result.budgetMessage).toContain('budget cap reached (D043)');
    const written = JSON.parse(readFileSync(packPath, 'utf8')) as QuestionPackFile;
    expect(written.questions.map((question) => question.id)).toEqual(['geografija-701']);
  });

  it('drops an unusable Commons image before any chat call', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'img-bad.json');
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');

    const { impl, calls } = makeFetch({
      commons: () =>
        commonsPayload([
          commonsPage({ thumburl: 'http://upload.wikimedia.org/x.jpg' }),
          commonsPage({ title: 'File:Artistless.jpg', index: 1, artist: '' }),
        ]),
      chat: () => chatReply({}),
    });

    const result = await generateImageQuestions({
      packSlug: 'img-bad',
      category: 'geografija',
      count: 2,
      packPath,
      schema,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9/v1',
      model: 'test-model',
      fetchImpl: impl,
      logPath,
    });

    expect(result.kept).toBe(0);
    expect(result.dropped).toHaveLength(2);
    expect(result.dropped[0]!.reason).toContain('media.image');
    expect(result.dropped[1]!.reason).toContain('source.text');
    expect(calls.filter((call) => call.url.endsWith('/chat/completions'))).toHaveLength(0);
    expect(existsSync(packPath)).toBe(false);
  });
});

describe('runImage CLI', () => {
  const offlineEnv = {
    LLM_API_KEY: 'test-key',
    LLM_BASE_URL: 'http://localhost:9/v1',
    LLM_MODEL: 'test-model',
  };

  it('prints usage and returns 0 for --help', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const code = await runImage(['--help'], { env: offlineEnv });
      expect(code).toBe(0);
      const output = logSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(output).toContain('questions:image');
      expect(output).toContain('--budget');
      expect(USAGE).toContain('questions:image');
    } finally {
      logSpy.mockRestore();
    }
  });

  it('rejects a bad --mode and a bad --budget before any request', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    try {
      expect(
        await runImage(
          ['--pack', 'img-x', '--category', 'geografija', '--count', '1', '--mode', 'jeopardy'],
          { env: offlineEnv, fetchImpl },
        ),
      ).toBe(1);
      expect(
        await runImage(
          ['--pack', 'img-x', '--category', 'geografija', '--count', '1', '--budget', '0'],
          { env: offlineEnv, fetchImpl },
        ),
      ).toBe(1);
      const output = errorSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(output).toContain('--mode must be one of: classic, fibbage');
      expect(output).toContain('--budget must be a positive USD amount');
    } finally {
      errorSpy.mockRestore();
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('exits non-zero without writing when the Commons request fails', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'img-fail-commons.json');
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchImpl = (async () => ({
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
      text: async () => 'try later',
      json: async () => ({}),
    })) as unknown as typeof fetch;

    try {
      const code = await runImage(
        ['--pack', 'img-fail-commons', '--category', 'geografija', '--count', '1'],
        { env: offlineEnv, fetchImpl, logPath, packPath },
      );
      expect(code).toBe(1);
      const output = errorSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(output).toContain('questions:image failed: Commons API returned HTTP 503');
    } finally {
      errorSpy.mockRestore();
      logSpy.mockRestore();
    }
    expect(existsSync(packPath)).toBe(false);
  });

  it('exits non-zero without writing when the chat API fails', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'img-fail-chat.json');
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchImpl = (async (url: string | URL | Request) => {
      if (String(url).startsWith(COMMONS_API_URL)) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          json: async () => commonsPayload([commonsPage()]),
          text: async () => '',
        } as unknown as Response;
      }
      return {
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        text: async () => 'boom',
        json: async () => ({}),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    try {
      const code = await runImage(
        ['--pack', 'img-fail-chat', '--category', 'geografija', '--count', '1'],
        { env: offlineEnv, fetchImpl, logPath, packPath },
      );
      expect(code).toBe(1);
      const output = errorSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(output).toContain('questions:image failed: chat API returned HTTP 500');
    } finally {
      errorSpy.mockRestore();
      logSpy.mockRestore();
    }
    expect(existsSync(packPath)).toBe(false);
  });

  it('prints per-call usage, kept/dropped counts and the cumulative cost', async () => {
    const dir = makeTempDir();
    const packPath = path.join(dir, 'img-cli.json');
    const logPath = path.join(dir, 'logs', 'questions-ai.jsonl');
    const { impl } = makeFetch({
      commons: () => commonsPayload([commonsPage()]),
      chat: () =>
        chatReply(
          {
            id: 'geografija-701',
            prompt: 'Kuris Lietuvos miestas matomas nuotraukoje?',
            answers: ['Vilnius'],
            choices: ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai'],
            media: { alt: 'Vilniaus panorama' },
          },
          { prompt_tokens: 120, completion_tokens: 45, total_tokens: 165, cost: 0.0004 },
        ),
    });

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const code = await runImage(
        [
          '--pack',
          'img-cli',
          '--category',
          'geografija',
          '--count',
          '1',
          '--mode',
          'classic',
          '--difficulty',
          'easy',
        ],
        { env: offlineEnv, fetchImpl: impl, logPath, packPath },
      );
      expect(code).toBe(0);
      const output = logSpy.mock.calls.map((args) => args.join(' ')).join('\n');
      expect(output).toContain('call 1 (File:Vilnius.jpg): tokens: 120 in / 45 out, cost: $0.0004');
      expect(output).toContain('kept 1, dropped 0');
      expect(output).toContain(`log: ${logPath}`);
      expect(output).toContain('logged cost so far: $0.0004');
    } finally {
      logSpy.mockRestore();
    }
  });
});

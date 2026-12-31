import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  selectClassicQuestions,
  selectFibbageQuestions,
  type ClassicQuestion,
  type FibbageQuestion,
} from './game.js';

export interface QuestionPack {
  schemaVersion: number;
  pack: string;
  categories: Record<string, string>;
  questions: unknown[];
}

/** Types whose `answers[0]` must be one of `choices`, as in the CLI validator (B002). */
const CHOICE_TYPES = ['multiple_choice', 'true_false'];

/** The pack's category map when it is a plain object; null otherwise. */
function readCategories(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

/**
 * The cross-field problems of one question (B002): the same rules
 * `questionCrossFieldProblems` in `scripts/questions.mjs` enforces, which JSON Schema
 * cannot express. Returns the first problem line, or null when the question passes.
 */
function crossFieldProblem(
  question: unknown,
  categories: Record<string, unknown>,
): string | null {
  if (typeof question !== 'object' || question === null || Array.isArray(question)) {
    return 'question is not an object';
  }
  const record = question as Record<string, unknown>;
  // B043: a question without a usable id is kept by nothing downstream (the game parsers
  // drop it), so skip it with the one warning instead of counting it in `/api/info`.
  // The CLI catches the same case through the schema's `required: ["id"]`.
  if (typeof record.id !== 'string' || record.id === '') return 'question needs a non-empty id';
  if (typeof record.category !== 'string' || !Object.hasOwn(categories, record.category)) {
    return `category "${String(record.category)}" is not a key of the pack categories map`;
  }
  if (record.type === 'fibbage') {
    if (typeof record.prompt !== 'string' || !record.prompt.includes('___')) {
      return 'fibbage prompt must contain "___"';
    }
    if ('choices' in record) return 'fibbage questions must not have choices';
  }
  if (typeof record.type === 'string' && CHOICE_TYPES.includes(record.type)) {
    const answer = Array.isArray(record.answers) ? record.answers[0] : undefined;
    const choices = Array.isArray(record.choices) ? record.choices : [];
    if (answer !== undefined && !choices.includes(answer)) {
      return `answers[0] "${String(answer)}" is not one of the choices`;
    }
  }
  if (record.type === 'image') {
    const media = record.media as { image?: unknown } | null | undefined;
    if (
      typeof media !== 'object' ||
      media === null ||
      typeof media.image !== 'string' ||
      media.image.length === 0
    ) {
      return 'image questions need media.image';
    }
    if (typeof record.source !== 'object' || record.source === null) {
      return 'image questions need a source';
    }
  }
  return null;
}

/**
 * Keeps the questions of one pack that pass the cross-field rules (B002): a usable id, a
 * category key in the pack's map, a unique id inside the pack, and the per-type rules. A
 * malformed question is skipped with one warning instead of stopping the server at boot.
 */
function validPackQuestions(pack: QuestionPack, packName: string): unknown[] {
  const categories = readCategories(pack.categories);
  // B044: an unusable `categories` map is one pack-level defect, not one per question.
  if (categories === null) {
    console.warn(`Skipping pack ${packName}: missing categories map`);
    return [];
  }
  const questions = Array.isArray(pack.questions) ? pack.questions : [];
  const seenIds = new Set<string>();
  const valid: unknown[] = [];

  questions.forEach((question, index) => {
    const record =
      typeof question === 'object' && question !== null && !Array.isArray(question)
        ? (question as Record<string, unknown>)
        : null;
    const id = typeof record?.id === 'string' && record.id !== '' ? record.id : null;
    const label = id !== null ? `"${id}"` : `#${index}`;
    let problem = crossFieldProblem(question, categories);
    if (problem === null && id !== null) {
      if (seenIds.has(id)) problem = `duplicate id "${id}"`;
      else seenIds.add(id);
    }
    if (problem !== null) {
      console.warn(`Skipping malformed question ${label} in pack ${packName}: ${problem}`);
      return;
    }
    valid.push(question);
  });

  return valid;
}

export function loadQuestionPacks(questionsDir: string): QuestionPack[] {
  const files = readdirSync(questionsDir)
    .filter((name) => name.endsWith('.json'))
    .sort();

  const packs: QuestionPack[] = [];
  for (const file of files) {
    const contents = readFileSync(path.join(questionsDir, file), 'utf8');
    let raw: Partial<QuestionPack> | null;
    try {
      raw = JSON.parse(contents) as Partial<QuestionPack> | null;
    } catch (error) {
      // B044: one unreadable pack file is skipped with one warning, never a boot failure.
      console.warn(`Skipping pack ${file}: ${(error as Error).message}`);
      continue;
    }
    const pack = (raw !== null && typeof raw === 'object' ? raw : {}) as QuestionPack;
    const packName = typeof pack.pack === 'string' && pack.pack !== '' ? pack.pack : file;
    packs.push({ ...pack, questions: validPackQuestions(pack, packName) });
  }
  return packs;
}

export interface LoadedQuestionSet {
  /** Number of questions that survived the loader checks. */
  questionCount: number;
  classicQuestions: ClassicQuestion[];
  fibbageQuestions: FibbageQuestion[];
}

/**
 * Reads every pack once, skips malformed questions with one warning each (B002) and
 * builds both question sets, so the server boots even when a question is broken.
 */
export function loadQuestions(questionsDir: string): LoadedQuestionSet {
  const packs = loadQuestionPacks(questionsDir);
  return {
    questionCount: packs.reduce((total, pack) => total + pack.questions.length, 0),
    classicQuestions: selectClassicQuestions(packs),
    fibbageQuestions: selectFibbageQuestions(packs),
  };
}

export function loadQuestionCount(questionsDir: string): number {
  return loadQuestionPacks(questionsDir).reduce((total, pack) => total + pack.questions.length, 0);
}

/** Every classic question of every pack in the folder, in pack order (S04). */
export function loadClassicQuestions(questionsDir: string): ClassicQuestion[] {
  return selectClassicQuestions(loadQuestionPacks(questionsDir));
}

/** Every fibbage question of every pack in the folder, in pack order (S09). */
export function loadFibbageQuestions(questionsDir: string): FibbageQuestion[] {
  return selectFibbageQuestions(loadQuestionPacks(questionsDir));
}

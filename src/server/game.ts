// Pure game state machine (S04, S05, S07, S09): classic rounds and the fibbage mode.
// No sockets, no timers of its own, no fs. The clock (now + timer callbacks) and the
// random source are injected so tests can drive the round directly; the registry wires
// the emitted events to WebSocket frames.

import {
  DEFAULT_QUESTION_COUNT,
  DIFFICULTY_CHOICES,
  FIBREVEAL_DURATION_MS,
  IMAGE_READY_TIMEOUT_MS,
  MAX_LIE_LENGTH,
  QUESTION_COUNTS,
  QUESTION_DURATIONS_MS,
  QUESTION_DURATION_MS,
  RECENT_QUESTION_LIMIT,
  REVEAL_DURATION_MS,
  SCOREBOARD_DURATION_MS,
  type DifficultyChoice,
  type FibRevealMessage,
  type FibRevealOption,
  type GameMode,
  type GamePhase,
  type QuestionCount,
  type QuestionDifficulty,
  type LieMessage,
  type PhoneFibRevealMessage,
  type PhoneRevealMessage,
  type ProgressMessage,
  type QuestionMessage,
  type QuestionReadyMessage,
  type QuestionType,
  type RevealMessage,
  type ScoreboardMessage,
  type StandingEntry,
  type VoteMessage,
} from '../shared/protocol.js';

export const MIN_CORRECT_POINTS = 500;
export const MAX_CORRECT_POINTS = 1000;
/** Fibbage scoring (S09): voting the truth, and each vote a lie fools. */
export const FIBGAGE_TRUTH_POINTS = 1000;
export const FIBGAGE_LIE_VOTE_POINTS = 500;

export interface GameClock {
  now(): number;
  setTimer(callback: () => void, delayMs: number): unknown;
  clearTimer(handle: unknown): void;
}

/** Real clock for the server: timers are unref'd so an idle test run can exit. */
export const systemClock: GameClock = {
  now: () => Date.now(),
  setTimer(callback, delayMs) {
    const handle = setTimeout(callback, delayMs);
    handle.unref?.();
    return handle;
  },
  clearTimer(handle) {
    clearTimeout(handle as NodeJS.Timeout);
  },
};

/** A classic question in pack order; `answers[0]` is the correct choice text (D016). */
export interface ClassicQuestion {
  id: string;
  /** Category slug, as the pack's `categories` map keys it. */
  category: string;
  /** Lithuanian category label from the pack's `categories` map. */
  categoryLabel: string;
  /** Difficulty from the pack (S16, D038); the lobby can filter on it. */
  difficulty: QuestionDifficulty;
  type: QuestionType;
  prompt: string;
  answers: string[];
  choices: string[];
  /** Image questions only (S13, D033): absolute https URL and Lithuanian alt text. */
  imageUrl?: string;
  imageAlt?: string;
}

/** The part of a question pack the classic selection reads. */
export interface QuestionPackSource {
  questions: readonly unknown[];
  /** The pack's `categories` map: slug -> Lithuanian label. */
  categories?: unknown;
}

/** A fibbage question (S09): a prompt with a blank and the accepted truths. */
export interface FibbageQuestion {
  id: string;
  category: string;
  categoryLabel: string;
  difficulty: QuestionDifficulty;
  type: 'fibbage';
  prompt: string;
  /** Every accepted truth; `answers[0]` is the option shown and scored as truth. */
  answers: string[];
  /** Image fibbage question only (S20): absolute https URL and Lithuanian alt text. */
  imageUrl?: string;
  imageAlt?: string;
}

/** The host's `startGame` options (S07, S09). */
export interface StartGameOptions {
  /** `classic` or `fibbage`; a missing mode becomes `classic`. */
  mode: GameMode;
  /** Round duration in ms; undefined keeps the game's default (20000 normally). */
  durationMs?: number;
  /** Category slugs to play; empty means every category. */
  categories: string[];
  /** `mixed` plays every difficulty; the other three filter the pool (S16, D038). */
  difficulty: DifficultyChoice;
  /** How many questions to borrow from the shuffled pool (S16, D038). */
  questionCount: QuestionCount;
}

/**
 * Validates the host's `startGame` frame. Returns null when the frame must be dropped:
 * a `durationMs` outside QUESTION_DURATIONS_MS, a `mode` other than `classic`/`fibbage`,
 * a `difficulty` outside DIFFICULTY_CHOICES, a `questionCount` outside QUESTION_COUNTS,
 * or a `categories` that is not an array of strings. Missing fields keep the defaults:
 * `durationMs` none, `mode` `classic`, `difficulty` `mixed`, `questionCount` 10. Unknown
 * category slugs are kept here and ignored when the question set is filtered.
 */
export function parseStartGameOptions(raw: {
  mode?: unknown;
  durationMs?: unknown;
  difficulty?: unknown;
  questionCount?: unknown;
  categories?: unknown;
}): StartGameOptions | null {
  let mode: GameMode = 'classic';
  if (raw.mode !== undefined) {
    if (raw.mode !== 'classic' && raw.mode !== 'fibbage') return null;
    mode = raw.mode;
  }

  let durationMs: number | undefined;
  if (raw.durationMs !== undefined) {
    if (typeof raw.durationMs !== 'number') return null;
    if (!(QUESTION_DURATIONS_MS as readonly number[]).includes(raw.durationMs)) return null;
    durationMs = raw.durationMs;
  }

  let difficulty: DifficultyChoice = 'mixed';
  if (raw.difficulty !== undefined) {
    if (!(DIFFICULTY_CHOICES as readonly unknown[]).includes(raw.difficulty)) return null;
    difficulty = raw.difficulty as DifficultyChoice;
  }

  let questionCount: QuestionCount = DEFAULT_QUESTION_COUNT;
  if (raw.questionCount !== undefined) {
    if (!(QUESTION_COUNTS as readonly unknown[]).includes(raw.questionCount)) return null;
    questionCount = raw.questionCount as QuestionCount;
  }

  let categories: string[] = [];
  if (raw.categories !== undefined) {
    if (!Array.isArray(raw.categories)) return null;
    if (!raw.categories.every((slug): slug is string => typeof slug === 'string')) return null;
    categories = [...raw.categories];
  }

  return durationMs === undefined
    ? { mode, categories, difficulty, questionCount }
    : { mode, durationMs, categories, difficulty, questionCount };
}

/** Questions whose category is in `categories`; an empty list keeps every one. */
export function filterQuestionsByCategory<T extends { category: string }>(
  questions: readonly T[],
  categories: readonly string[],
): T[] {
  if (categories.length === 0) return [...questions];
  const wanted = new Set(categories);
  return questions.filter((question) => wanted.has(question.category));
}

/** Questions of the chosen difficulty; `mixed` keeps every one (S16, D038). */
export function filterQuestionsByDifficulty<T extends { difficulty: QuestionDifficulty }>(
  questions: readonly T[],
  difficulty: DifficultyChoice,
): T[] {
  if (difficulty === 'mixed') return [...questions];
  return questions.filter((question) => question.difficulty === difficulty);
}

/**
 * Applies the S09 lie rule: trim, collapse inner whitespace, 1-80 characters. Returns
 * null when the raw text is not a usable lie. Comparison is left to the caller.
 */
export function normalizeLieText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  if ([...collapsed].length === 0) return null;
  if ([...collapsed].length > MAX_LIE_LENGTH) return null;
  return collapsed;
}

/** Case-insensitive comparison key for merging lies and rejecting a truth as a lie. */
export function lieKey(text: string): string {
  return text.trim().toLowerCase();
}

/**
 * The result of a phone's `lie` frame: `accepted`, `lie_is_truth` (answer the phone
 * should show the truth hint for) or `ignored` (silent drop).
 */
export type LieSubmitResult = 'accepted' | 'lie_is_truth' | 'ignored';

interface OpenQuestion {
  index: number;
  choices: string[];
  correctIndex: number;
  /** Null while an image question waits for the TV to report the image painted (S13). */
  endsAt: number | null;
  message: QuestionMessage;
  answers: Map<string, AcceptedAnswer>;
}

interface AcceptedAnswer {
  choice: number;
  answeredAt: number;
  points: number;
}

interface OpenLie {
  index: number;
  prompt: string;
  /** Every accepted truth of this question; a lie equal to any of them is rejected. */
  answers: string[];
  /** Null while an image fibbage question waits for the TV to report the image (S20). */
  endsAt: number | null;
  /** The image of an image fibbage question (S20); shown in lie, vote and fibreveal. */
  imageUrl?: string;
  imageAlt?: string;
  message: LieMessage;
  /** First accepted lie per player, normalised; insertion order drives option order. */
  lies: Map<string, string>;
}

/** One vote option after the lies were merged and shuffled server-side. */
interface VoteOption {
  text: string;
  isTruth: boolean;
  /** Player ids whose lie this option holds; empty for the truth. */
  authors: string[];
}

interface OpenVote {
  index: number;
  prompt: string;
  endsAt: number;
  options: VoteOption[];
  truthText: string;
  /** The image of an image fibbage question (S20); carried on to the fibreveal. */
  imageUrl?: string;
  imageAlt?: string;
  message: VoteMessage;
  votes: Map<string, number>;
}

interface FibRevealState {
  message: FibRevealMessage;
  truthIndex: number;
  truthText: string;
  votes: Map<string, number>;
}

export interface GamePlayerState {
  playerId: string;
  connected: boolean;
  number: number;
  nickname: string;
}

interface RosterEntry {
  number: number;
  nickname: string;
  connected: boolean;
}

export type GameEvent =
  | { type: 'question'; message: QuestionMessage }
  | { type: 'questionReady'; message: QuestionReadyMessage }
  | { type: 'progress'; message: ProgressMessage }
  | { type: 'reveal'; message: RevealMessage }
  | { type: 'lie'; message: LieMessage }
  | { type: 'vote'; message: VoteMessage }
  | { type: 'fibreveal'; message: FibRevealMessage }
  | { type: 'scoreboard'; message: ScoreboardMessage }
  /** Phase or scores changed: the registry rebroadcasts `room` (it carries `phase`). */
  | { type: 'phase' };

export interface GameOptions {
  questions: readonly ClassicQuestion[];
  /** Fibbage questions of every loaded pack; missing means no fibbage game (S09). */
  fibbageQuestions?: readonly FibbageQuestion[];
  clock?: GameClock;
  random?: () => number;
  questionDurationMs?: number;
  revealDurationMs?: number;
  fibRevealDurationMs?: number;
  scoreboardDurationMs?: number;
  /** How long an image question waits for the TV's `imageReady` before the fallback (S13). */
  imageReadyTimeoutMs?: number;
  onEvent?: (event: GameEvent) => void;
}

/** Pick the scores `500..1000` from the time left when the answer was accepted. */
export function scoreForAnswer(answeredAt: number, endsAt: number, durationMs: number): number {
  const remaining = Math.max(0, endsAt - answeredAt);
  if (durationMs <= 0) return MAX_CORRECT_POINTS;
  const bonus = Math.round((MAX_CORRECT_POINTS - MIN_CORRECT_POINTS) * (remaining / durationMs));
  return MIN_CORRECT_POINTS + Math.min(MAX_CORRECT_POINTS - MIN_CORRECT_POINTS, Math.max(0, bonus));
}

function readCategoryLabels(raw: unknown): Record<string, string> {
  const labels: Record<string, string> = {};
  if (typeof raw !== 'object' || raw === null) return labels;
  for (const [slug, label] of Object.entries(raw)) {
    if (typeof label === 'string' && label !== '') labels[slug] = label;
  }
  return labels;
}

/**
 * The `media` block of an image question (S13, D033): an absolute `https://` image URL
 * and a Lithuanian alt text. Anything else skips the question, like a malformed classic one.
 */
function parseImageMedia(raw: unknown): { imageUrl: string; imageAlt: string } | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const media = raw as Record<string, unknown>;
  if (typeof media.image !== 'string' || !media.image.startsWith('https://')) return null;
  if (/\s/.test(media.image)) return null;
  if (typeof media.alt !== 'string' || media.alt.trim() === '') return null;
  return { imageUrl: media.image, imageAlt: media.alt };
}

/** Reads the pack's `difficulty` (S16, D038); anything but easy/medium/hard is malformed. */
function parseDifficulty(raw: unknown): QuestionDifficulty | null {
  if (raw === 'easy' || raw === 'medium' || raw === 'hard') return raw;
  return null;
}

function parseClassicQuestion(
  raw: unknown,
  categoryLabels: Record<string, string>,
): ClassicQuestion | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const question = raw as Record<string, unknown>;
  if (
    question.type !== 'multiple_choice' &&
    question.type !== 'true_false' &&
    question.type !== 'image'
  ) {
    return null;
  }
  if (typeof question.id !== 'string' || question.id === '') return null;
  if (typeof question.category !== 'string' || question.category === '') return null;
  const difficulty = parseDifficulty(question.difficulty);
  if (difficulty === null) return null;
  if (typeof question.prompt !== 'string' || question.prompt.trim() === '') return null;
  if (!Array.isArray(question.choices) || question.choices.length < 2) return null;
  if (!question.choices.every((choice): choice is string => typeof choice === 'string' && choice.trim() !== '')) {
    return null;
  }
  // One correct index cannot mark two identical tiles, so duplicate choices are skipped.
  if (new Set(question.choices).size !== question.choices.length) return null;
  if (!Array.isArray(question.answers) || typeof question.answers[0] !== 'string') return null;
  const answers = question.answers.filter((answer): answer is string => typeof answer === 'string');
  const correctText = answers[0];
  if (correctText === undefined || !question.choices.includes(correctText)) return null;
  // Image questions carry a media block (S13); a missing or broken one skips the question.
  const media = question.type === 'image' ? parseImageMedia(question.media) : null;
  if (question.type === 'image' && media === null) return null;
  return {
    id: question.id,
    category: question.category,
    // The pack's `categories` map carries the Lithuanian label; the slug is the fallback.
    categoryLabel: categoryLabels[question.category] ?? question.category,
    difficulty,
    type: question.type,
    prompt: question.prompt,
    answers,
    choices: question.choices,
    ...(media === null ? {} : { imageUrl: media.imageUrl, imageAlt: media.imageAlt }),
  };
}

/**
 * Classic question set: every `multiple_choice`, `true_false` and `image` question of every
 * loaded pack, in pack order. Fibbage questions and malformed classic entries are skipped.
 */
export function selectClassicQuestions(sources: readonly QuestionPackSource[]): ClassicQuestion[] {
  const selected: ClassicQuestion[] = [];
  for (const source of sources) {
    const categoryLabels = readCategoryLabels(source.categories);
    for (const raw of source.questions) {
      const question = parseClassicQuestion(raw, categoryLabels);
      if (question !== null) selected.push(question);
    }
  }
  return selected;
}

function parseFibbageQuestion(
  raw: unknown,
  categoryLabels: Record<string, string>,
): FibbageQuestion | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const question = raw as Record<string, unknown>;
  if (question.type !== 'fibbage') return null;
  if (typeof question.id !== 'string' || question.id === '') return null;
  if (typeof question.category !== 'string' || question.category === '') return null;
  const difficulty = parseDifficulty(question.difficulty);
  if (difficulty === null) return null;
  if (typeof question.prompt !== 'string' || question.prompt.trim() === '') return null;
  if (!Array.isArray(question.answers)) return null;
  if (!question.answers.every((answer): answer is string => typeof answer === 'string' && answer.trim() !== '')) {
    return null;
  }
  const answers = question.answers as string[];
  if (answers.length === 0) return null;
  // S20: a fibbage question may carry an image. A malformed media block keeps the
  // question playing without an image instead of dropping it.
  const media = parseImageMedia(question.media);
  return {
    id: question.id,
    category: question.category,
    categoryLabel: categoryLabels[question.category] ?? question.category,
    difficulty,
    type: 'fibbage',
    prompt: question.prompt,
    answers,
    ...(media === null ? {} : { imageUrl: media.imageUrl, imageAlt: media.imageAlt }),
  };
}

/**
 * Fibbage question set: every `fibbage` question of every loaded pack, in pack order.
 * Malformed entries are skipped, like the classic set (S09).
 */
export function selectFibbageQuestions(
  sources: readonly QuestionPackSource[],
): FibbageQuestion[] {
  const selected: FibbageQuestion[] = [];
  for (const source of sources) {
    const categoryLabels = readCategoryLabels(source.categories);
    for (const raw of source.questions) {
      const question = parseFibbageQuestion(raw, categoryLabels);
      if (question !== null) selected.push(question);
    }
  }
  return selected;
}

/** Fisher-Yates shuffle of any list; returns a new array, never mutates the source. */
export function shuffleList<T>(items: readonly T[], random: () => number): T[] {
  const order = items.map((_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swapWith = Math.min(index, Math.floor(random() * (index + 1)));
    const held = order[index]!;
    order[index] = order[swapWith]!;
    order[swapWith] = held;
  }
  return order.map((originalIndex) => items[originalIndex]!);
}

/** Fisher-Yates shuffle of the choices, returning the new correct index alongside. */
export function shuffleChoices(
  question: Pick<ClassicQuestion, 'choices' | 'answers'>,
  random: () => number,
): { choices: string[]; correctIndex: number } {
  const order = question.choices.map((_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swapWith = Math.min(index, Math.floor(random() * (index + 1)));
    const held = order[index]!;
    order[index] = order[swapWith]!;
    order[swapWith] = held;
  }
  const originalCorrect = question.choices.indexOf(question.answers[0] ?? '');
  return {
    choices: order.map((originalIndex) => question.choices[originalIndex]!),
    correctIndex: order.indexOf(originalCorrect),
  };
}

export class Game {
  /** Every loaded classic question, in pack order. */
  private readonly questions: readonly ClassicQuestion[];
  /** Every loaded fibbage question, in pack order (S09). */
  private readonly fibbageQuestions: readonly FibbageQuestion[];
  /** The classic questions of the running (or last) game, after the category filter. */
  private playQuestions: readonly ClassicQuestion[];
  /** The fibbage questions of the running (or last) game, after the category filter. */
  private playFibbageQuestions: readonly FibbageQuestion[];
  /** The mode of the running (or last) game; `playAgain` resets it to classic. */
  private mode: GameMode = 'classic';
  private readonly clock: GameClock;
  private readonly random: () => number;
  /** Default round duration when the host sends no `durationMs`. */
  private readonly defaultQuestionDurationMs: number;
  /** Round duration of the running game; scales the answer score and sets lie/vote (S07, S09). */
  private questionDurationMs: number;
  private readonly revealDurationMs: number;
  private readonly fibRevealDurationMs: number;
  private readonly scoreboardDurationMs: number;
  private readonly imageReadyTimeoutMs: number;
  private readonly onEvent: (event: GameEvent) => void;

  private phaseValue: GamePhase = 'lobby';
  private questionIndex = -1;
  private openQuestion: OpenQuestion | null = null;
  private reveal: RevealMessage | null = null;
  private openLie: OpenLie | null = null;
  private openVote: OpenVote | null = null;
  private fibReveal: FibRevealState | null = null;
  private lastScoreboard: ScoreboardMessage | null = null;
  /** Everyone on the room's roster, with the identity the standings need. */
  private readonly roster = new Map<string, RosterEntry>();
  /** Players taking part in the current game; late joiners stay spectators. */
  private readonly participants = new Set<string>();
  private readonly scores = new Map<string, number>();
  /** Connected participants only: a spectator never affects the round's progress. */
  private readonly connected = new Set<string>();
  /** Ranks from the previous scoreboard; null until the first one is emitted. */
  private previousRanks: Map<string, number> | null = null;
  /**
   * Ids of the most recently shown questions, newest last, at most
   * RECENT_QUESTION_LIMIT (S17, D039). Shared by classic and fibbage, across games and
   * `playAgain`; server-side only, never part of a protocol frame.
   */
  private readonly recentQuestions: string[] = [];
  private timer: unknown = null;
  private disposed = false;

  constructor(options: GameOptions) {
    this.questions = options.questions;
    this.fibbageQuestions = options.fibbageQuestions ?? [];
    this.playQuestions = options.questions;
    this.playFibbageQuestions = this.fibbageQuestions;
    this.clock = options.clock ?? systemClock;
    this.random = options.random ?? Math.random;
    this.defaultQuestionDurationMs = options.questionDurationMs ?? QUESTION_DURATION_MS;
    this.questionDurationMs = this.defaultQuestionDurationMs;
    this.revealDurationMs = options.revealDurationMs ?? REVEAL_DURATION_MS;
    this.fibRevealDurationMs = options.fibRevealDurationMs ?? FIBREVEAL_DURATION_MS;
    this.scoreboardDurationMs = options.scoreboardDurationMs ?? SCOREBOARD_DURATION_MS;
    this.imageReadyTimeoutMs = options.imageReadyTimeoutMs ?? IMAGE_READY_TIMEOUT_MS;
    this.onEvent = options.onEvent ?? (() => {});
  }

  get phase(): GamePhase {
    return this.phaseValue;
  }

  /** Number of questions the running (or last) game planned, after the filters and cap. */
  get questionCount(): number {
    return this.mode === 'fibbage'
      ? this.playFibbageQuestions.length
      : this.playQuestions.length;
  }

  /**
   * Ids of the most recently shown questions of this room, newest last (S17, D039).
   * A snapshot for the server and its tests only; it never travels in a client frame.
   *
   * @internal Not a supported seam: it exists so tests can observe the room's memory.
   */
  get recentQuestionIds(): readonly string[] {
    return [...this.recentQuestions];
  }

  /** The open question for a TV that (re)connects mid-question; null in other phases. */
  get currentQuestion(): QuestionMessage | null {
    if (this.phaseValue !== 'question') return null;
    return this.openQuestion?.message ?? null;
  }

  /** The current `lie` frame for a TV that (re)connects during the lie phase (S09). */
  get currentLie(): LieMessage | null {
    if (this.phaseValue !== 'lie') return null;
    return this.openLie?.message ?? null;
  }

  /** The current `vote` frame for a TV that (re)connects during the vote phase (S09). */
  get currentVote(): VoteMessage | null {
    if (this.phaseValue !== 'vote') return null;
    return this.openVote?.message ?? null;
  }

  /** The fibreveal for a TV that (re)connects during the 8 s reveal (S09). */
  get currentFibReveal(): FibRevealMessage | null {
    if (this.phaseValue !== 'fibreveal') return null;
    return this.fibReveal?.message ?? null;
  }

  /** The current reveal for a TV that (re)connects during the reveal. */
  get currentReveal(): RevealMessage | null {
    if (this.phaseValue !== 'reveal') return null;
    return this.reveal;
  }

  get currentProgress(): ProgressMessage | null {
    if (this.phaseValue !== 'question' || this.openQuestion === null) return null;
    return this.buildProgress();
  }

  /** The standings for a TV or phone that (re)connects during the scoreboard or finished. */
  get currentScoreboard(): ScoreboardMessage | null {
    if (this.phaseValue !== 'scoreboard' && this.phaseValue !== 'finished') return null;
    return this.lastScoreboard;
  }

  scoreOf(playerId: string): number {
    return this.scores.get(playerId) ?? 0;
  }

  /** Whether this player takes part in the current game (false for a late joiner). */
  isParticipant(playerId: string): boolean {
    return this.participants.has(playerId);
  }

  hasAnswered(playerId: string): boolean {
    return this.openQuestion?.answers.has(playerId) ?? false;
  }

  hasSubmittedLie(playerId: string): boolean {
    return this.openLie?.lies.has(playerId) ?? false;
  }

  hasVoted(playerId: string): boolean {
    return this.openVote?.votes.has(playerId) ?? false;
  }

  /**
   * Keeps the roster, the connected set and the score table in step with the room.
   * A player who joins while a game is running is a spectator: score 0, no question,
   * not in the standings, and only a participant of the next game.
   */
  syncPlayers(players: readonly GamePlayerState[]): void {
    const onRoster = new Set<string>();
    for (const player of players) {
      onRoster.add(player.playerId);
      this.roster.set(player.playerId, {
        number: player.number,
        nickname: player.nickname,
        connected: player.connected,
      });
    }

    // A player who left the roster is dropped from the game, scores and standings.
    for (const playerId of [...this.roster.keys()]) {
      if (onRoster.has(playerId)) continue;
      this.roster.delete(playerId);
      this.participants.delete(playerId);
      this.scores.delete(playerId);
      this.forgetPreviousRank(playerId);
    }

    // New roster members join the game only in the lobby; during a run and in `finished`
    // they spectate the game that just ended (B008), and `playAgain` lets them in.
    const acceptingPlayers = this.phaseValue === 'lobby';
    for (const player of players) {
      if (this.participants.has(player.playerId)) continue;
      if (!acceptingPlayers) continue;
      this.participants.add(player.playerId);
      this.scores.set(player.playerId, 0);
    }

    // Only connected participants count towards the round's progress and early end.
    const nextConnected = new Set<string>();
    for (const [playerId, entry] of this.roster) {
      if (entry.connected && this.participants.has(playerId)) nextConnected.add(playerId);
    }
    const changed =
      nextConnected.size !== this.connected.size ||
      [...nextConnected].some((playerId) => !this.connected.has(playerId));
    if (!changed) return;

    this.connected.clear();
    for (const playerId of nextConnected) this.connected.add(playerId);

    if (this.phaseValue === 'question' && this.openQuestion !== null) {
      this.emit({ type: 'progress', message: this.buildProgress() });
      if (this.allConnectedAnswered()) this.endQuestion();
      return;
    }
    if (this.phaseValue === 'lie' && this.openLie !== null) {
      if (this.allConnectedSubmitted()) this.endLie();
      return;
    }
    if (this.phaseValue === 'vote' && this.openVote !== null) {
      if (this.allConnectedVoted()) this.endVote();
    }
  }

  /**
   * Opens the first question of the chosen mode, duration, categories, difficulty and
   * question count (S07, S09, S16). The filtered pool is shuffled with the injected random
   * (Fisher-Yates) and the game borrows up to `questionCount` questions from it; a pool
   * smaller than the requested count still starts and plays what exists, and `total` in
   * the frames is that planned count. Questions whose id is in the recent list are
   * excluded first (S17, D039), relaxing the oldest recent ids only when the pool would
   * otherwise be too small. Returns false when not in `lobby` or when the filtered pool is
   * empty; a failed start leaves the room exactly as it was.
   */
  start(options: Partial<StartGameOptions> = {}): boolean {
    if (this.phaseValue !== 'lobby') return false;
    const mode: GameMode = options.mode ?? 'classic';
    const categories = options.categories ?? [];
    const difficulty = options.difficulty ?? 'mixed';
    const questionCount = options.questionCount ?? DEFAULT_QUESTION_COUNT;
    if (mode === 'fibbage') {
      const pool = filterQuestionsByDifficulty(
        filterQuestionsByCategory(this.fibbageQuestions, categories),
        difficulty,
      );
      const drawn = this.drawQuestions(pool, questionCount);
      if (drawn === null) return false;
      this.playFibbageQuestions = drawn;
    } else {
      const pool = filterQuestionsByDifficulty(
        filterQuestionsByCategory(this.questions, categories),
        difficulty,
      );
      const drawn = this.drawQuestions(pool, questionCount);
      if (drawn === null) return false;
      this.playQuestions = drawn;
    }
    this.mode = mode;
    this.questionDurationMs = options.durationMs ?? this.defaultQuestionDurationMs;
    // Everyone in the lobby at start plays; late joiners spectate until the next game.
    for (const playerId of this.roster.keys()) {
      this.participants.add(playerId);
      if (!this.scores.has(playerId)) this.scores.set(playerId, 0);
    }
    this.lastScoreboard = null;
    this.previousRanks = null;
    this.openLie = null;
    this.openVote = null;
    this.fibReveal = null;
    this.openNextQuestion(0);
    return true;
  }

  /**
   * Host action at `finished`: zeroes the scores, keeps every player and their identity,
   * lets the spectators of the old game in, and returns the room to `lobby`. The mode
   * resets to `classic` (S09).
   */
  playAgain(): boolean {
    if (this.phaseValue !== 'finished') return false;
    this.resetToLobby();
    return true;
  }

  /**
   * Host action in any running phase (S32, D050): ends the game at once with no scoring
   * and no reveal, drops every open frame and pending timer, and returns the room to
   * `lobby`. Players and their identities stay; spectators of the stopped game become
   * lobby players again. The recent-questions memory is kept (D039). Returns false in
   * `lobby`.
   */
  stop(): boolean {
    if (this.phaseValue === 'lobby') return false;
    this.resetToLobby();
    return true;
  }

  /**
   * Accepts the first answer per player while the question is open. Invalid, late and
   * duplicate answers are ignored silently: no score change, no event, `false`.
   */
  submitAnswer(playerId: string, index: unknown, choice: unknown): boolean {
    const open = this.openQuestion;
    if (this.phaseValue !== 'question' || open === null) return false;
    if (!this.participants.has(playerId)) return false;
    if (typeof index !== 'number' || !Number.isInteger(index) || index !== open.index) return false;
    if (typeof choice !== 'number' || !Number.isInteger(choice)) return false;
    if (choice < 0 || choice >= open.choices.length) return false;
    if (open.answers.has(playerId)) return false;
    // S13: an image question accepts no answer before its timer started.
    const endsAt = open.endsAt;
    if (endsAt === null) return false;
    const answeredAt = this.clock.now();
    if (answeredAt > endsAt) return false;

    const points =
      choice === open.correctIndex
        ? scoreForAnswer(answeredAt, endsAt, this.questionDurationMs)
        : 0;
    open.answers.set(playerId, { choice, answeredAt, points });
    if (!this.scores.has(playerId)) this.scores.set(playerId, 0);
    if (points > 0) this.scores.set(playerId, this.scoreOf(playerId) + points);

    this.emit({ type: 'progress', message: this.buildProgress() });
    if (this.allConnectedAnswered()) this.endQuestion();
    return true;
  }

  /**
   * TV -> game (S13, D033, S20): the image of the open classic question or of the open
   * fibbage `lie` phase is painted, or the TV reported a failed load (`failed: true`).
   * Starts the round timer and answers `true`; a wrong or non-integer index, a question
   * that is not waiting for an image, a second frame, a non-boolean `failed` and any
   * other phase are ignored silently.
   */
  imageReady(index: unknown, failed?: unknown): boolean {
    if (failed !== undefined && typeof failed !== 'boolean') return false;
    if (this.phaseValue === 'question') {
      const open = this.openQuestion;
      if (open === null) return false;
      if (typeof index !== 'number' || !Number.isInteger(index) || index !== open.index) {
        return false;
      }
      if (open.endsAt !== null) return false;
      this.startQuestionTimer(open, true);
      return true;
    }
    if (this.phaseValue === 'lie') {
      const open = this.openLie;
      if (open === null) return false;
      if (typeof index !== 'number' || !Number.isInteger(index) || index !== open.index) {
        return false;
      }
      if (open.endsAt !== null) return false;
      this.startLieTimer(open, true);
      return true;
    }
    return false;
  }

  /**
   * The reveal as one phone sees it (S07): only that player's own result. Null for a
   * spectator and outside `reveal`, so the correct index never reaches a phone.
   */
  phoneRevealFor(playerId: string): PhoneRevealMessage | null {
    const reveal = this.reveal;
    const open = this.openQuestion;
    if (this.phaseValue !== 'reveal' || reveal === null || open === null) return null;
    if (!this.participants.has(playerId)) return null;
    const answer = open.answers.get(playerId);
    return {
      type: 'reveal',
      index: reveal.index,
      correct: answer !== undefined && answer.choice === open.correctIndex,
      points: answer?.points ?? 0,
      // The correct choice text from the pack; never a player string.
      correctText: reveal.choices[open.correctIndex] ?? '',
    };
  }

  /**
   * Accepts the first lie per player while `lie` is open (S09). Trimmed and whitespace
   * collapsed, 1-80 characters; a text equal to any accepted truth answers with
   * `lie_is_truth`; every other bad, late or duplicate frame is ignored silently.
   */
  submitLie(playerId: string, index: unknown, text: unknown): LieSubmitResult {
    const open = this.openLie;
    if (this.phaseValue !== 'lie' || open === null) return 'ignored';
    if (!this.participants.has(playerId)) return 'ignored';
    if (typeof index !== 'number' || !Number.isInteger(index) || index !== open.index) {
      return 'ignored';
    }
    if (open.lies.has(playerId)) return 'ignored';
    // S20: an image fibbage question accepts no lie before its timer started.
    if (open.endsAt === null) return 'ignored';
    if (this.clock.now() > open.endsAt) return 'ignored';

    const normalized = normalizeLieText(text);
    if (normalized === null) return 'ignored';
    const key = lieKey(normalized);
    if (open.answers.some((answer) => lieKey(answer) === key)) return 'lie_is_truth';

    open.lies.set(playerId, normalized);
    if (this.allConnectedSubmitted()) this.endLie();
    return 'accepted';
  }

  /**
   * Accepts the first vote per player while `vote` is open (S09). A vote for the option
   * holding the player's own lie, a bad index, a late vote and a duplicate are ignored.
   */
  submitVote(playerId: string, index: unknown, optionId: unknown): boolean {
    const open = this.openVote;
    if (this.phaseValue !== 'vote' || open === null) return false;
    if (!this.participants.has(playerId)) return false;
    if (typeof index !== 'number' || !Number.isInteger(index) || index !== open.index) return false;
    if (typeof optionId !== 'number' || !Number.isInteger(optionId)) return false;
    if (optionId < 0 || optionId >= open.options.length) return false;
    if (open.votes.has(playerId)) return false;
    if (this.clock.now() > open.endsAt) return false;
    const option = open.options[optionId];
    if (option === undefined || option.authors.includes(playerId)) return false;

    open.votes.set(playerId, optionId);
    if (this.allConnectedVoted()) this.endVote();
    return true;
  }

  /**
   * The fibbage reveal as one phone sees it (S09): only that player's own result, never
   * author names, other players' points or the TV option list.
   */
  phoneFibRevealFor(playerId: string): PhoneFibRevealMessage | null {
    const state = this.fibReveal;
    if (this.phaseValue !== 'fibreveal' || state === null) return null;
    if (!this.participants.has(playerId)) return null;
    return {
      type: 'fibreveal',
      index: state.message.index,
      correct: state.votes.get(playerId) === state.truthIndex,
      points: state.message.points[playerId] ?? 0,
      truthText: state.truthText,
    };
  }

  /** Cancels pending timers when the room is deleted. */
  dispose(): void {
    this.disposed = true;
    this.clearTimer();
  }

  // Internals -------------------------------------------------------------

  /**
   * Shared reset of `playAgain` and `stop` (S32): cancels the pending timer, drops every
   * open question/lie/vote/reveal frame, zeroes the scores and lets every player on the
   * roster (spectators included) into the next game. The recent-questions memory stays.
   */
  private resetToLobby(): void {
    this.clearTimer();
    this.phaseValue = 'lobby';
    this.mode = 'classic';
    this.questionIndex = -1;
    this.openQuestion = null;
    this.reveal = null;
    this.openLie = null;
    this.openVote = null;
    this.fibReveal = null;
    this.lastScoreboard = null;
    this.previousRanks = null;
    this.participants.clear();
    this.scores.clear();
    this.connected.clear();
    for (const [playerId, entry] of this.roster) {
      this.participants.add(playerId);
      this.scores.set(playerId, 0);
      if (entry.connected) this.connected.add(playerId);
    }
    this.emit({ type: 'phase' });
  }

  /**
   * Draws the game's questions (S16, S17): the filtered pool without the recent ids,
   * shuffled with the injected random and capped at `questionCount`. If fewer than
   * `min(questionCount, pool.length)` questions remain, the oldest recent ids are dropped
   * one by one until enough do, so a small pool never refuses to start. Only a recent id
   * that is in this pool is dropped, so a short or filtered pool never forgets ids from
   * another mode (B061), and the relaxation works on a local copy written back only after
   * the draw succeeds. Returns null when the pool is empty.
   */
  private drawQuestions<T extends { id: string }>(
    pool: readonly T[],
    questionCount: number,
  ): T[] | null {
    if (pool.length === 0) return null;
    const needed = Math.min(questionCount, pool.length);
    // How many pool entries each id has, so relaxing one id costs no re-filter (B062).
    const poolCounts = new Map<string, number>();
    for (const question of pool) {
      poolCounts.set(question.id, (poolCounts.get(question.id) ?? 0) + 1);
    }
    const recent = [...this.recentQuestions];
    const excluded = new Set(recent);
    let availableCount = 0;
    for (const question of pool) {
      if (!excluded.has(question.id)) availableCount += 1;
    }
    const dropped = new Set<string>();
    let dropIndex = 0;
    while (availableCount < needed && dropIndex < recent.length) {
      const oldest = recent[dropIndex];
      dropIndex += 1;
      if (oldest === undefined) break;
      const inPool = poolCounts.get(oldest);
      // An id outside this pool cannot be why the draw is short; dropping it would only
      // forget it for the next game (B061).
      if (inPool === undefined) continue;
      dropped.add(oldest);
      excluded.delete(oldest);
      availableCount += inPool;
    }
    const drawn = shuffleList(
      pool.filter((question) => !excluded.has(question.id)),
      this.random,
    ).slice(0, questionCount);
    if (dropped.size > 0) {
      const relaxed = recent.filter((id) => !dropped.has(id));
      this.recentQuestions.splice(0, this.recentQuestions.length, ...relaxed);
    }
    return drawn;
  }

  /** Records a shown question's id as the newest, capping the list at the limit (S17). */
  private rememberQuestion(questionId: string): void {
    const existing = this.recentQuestions.indexOf(questionId);
    if (existing >= 0) this.recentQuestions.splice(existing, 1);
    this.recentQuestions.push(questionId);
    if (this.recentQuestions.length > RECENT_QUESTION_LIMIT) {
      this.recentQuestions.splice(0, this.recentQuestions.length - RECENT_QUESTION_LIMIT);
    }
  }

  private openQuestionAt(index: number): void {
    const source = this.playQuestions[index];
    if (source === undefined) return;

    this.rememberQuestion(source.id);
    this.clearTimer();
    const { choices, correctIndex } = shuffleChoices(source, this.random);
    // S13: an image question waits for the TV's `imageReady`; the timer is not running yet.
    const imageUrl = source.type === 'image' ? source.imageUrl : undefined;
    const awaitingImage = imageUrl !== undefined;
    const message: QuestionMessage = {
      type: 'question',
      index,
      total: this.playQuestions.length,
      questionType: source.type,
      prompt: source.prompt,
      choices,
      endsAt: awaitingImage ? null : this.clock.now() + this.questionDurationMs,
      ...(imageUrl === undefined
        ? {}
        : {
            imageUrl,
            ...(source.imageAlt === undefined ? {} : { imageAlt: source.imageAlt }),
          }),
    };
    this.questionIndex = index;
    this.openQuestion = {
      index,
      choices,
      correctIndex,
      endsAt: message.endsAt,
      message,
      answers: new Map(),
    };
    this.reveal = null;
    this.phaseValue = 'question';
    if (awaitingImage) {
      // Fallback (S13): start the timer on the server when no `imageReady` arrives in time.
      this.timer = this.clock.setTimer(() => {
        this.timer = null;
        if (this.disposed) return;
        const open = this.openQuestion;
        if (this.phaseValue !== 'question' || open === null) return;
        if (open.index !== index || open.endsAt !== null) return;
        this.startQuestionTimer(open, true);
      }, this.imageReadyTimeoutMs);
    } else {
      this.startQuestionTimer(this.openQuestion, false);
    }

    this.emit({ type: 'question', message });
    this.emit({ type: 'progress', message: this.buildProgress() });
    this.emit({ type: 'phase' });
  }

  /**
   * Starts the answer window of the open question: `endsAt = now + durationMs` and one
   * deadline timer. `announce` adds the `questionReady` frame of image questions (S13).
   */
  private startQuestionTimer(open: OpenQuestion, announce: boolean): void {
    this.clearTimer();
    const index = open.index;
    const endsAt = this.clock.now() + this.questionDurationMs;
    open.endsAt = endsAt;
    // A TV that reconnects mid-question reads the running deadline off the same frame.
    open.message.endsAt = endsAt;
    this.timer = this.clock.setTimer(() => {
      this.timer = null;
      if (this.disposed) return;
      if (this.phaseValue === 'question' && this.openQuestion?.index === index) this.endQuestion();
    }, this.questionDurationMs);
    if (!announce) return;
    const ready: QuestionReadyMessage = { type: 'questionReady', index, endsAt };
    this.emit({ type: 'questionReady', message: ready });
  }

  private endQuestion(): void {
    const open = this.openQuestion;
    if (this.phaseValue !== 'question' || open === null) return;

    this.clearTimer();
    const counts = open.choices.map(() => 0);
    const points: Record<string, number> = {};
    for (const playerId of this.scores.keys()) points[playerId] = 0;
    for (const [playerId, answer] of open.answers) {
      counts[answer.choice] = (counts[answer.choice] ?? 0) + 1;
      points[playerId] = answer.points;
    }

    const imageUrl = open.message.imageUrl;
    const imageAlt = open.message.imageAlt;
    const reveal: RevealMessage = {
      type: 'reveal',
      index: open.index,
      correctIndex: open.correctIndex,
      choices: open.choices,
      counts,
      points,
      // S13: the TV keeps showing the image beside the correct tile during the reveal.
      ...(imageUrl === undefined ? {} : { imageUrl }),
      ...(imageAlt === undefined ? {} : { imageAlt }),
    };
    this.reveal = reveal;
    this.phaseValue = 'reveal';
    this.timer = this.clock.setTimer(() => {
      this.timer = null;
      if (this.disposed) return;
      if (this.phaseValue === 'reveal') this.advanceAfterReveal();
    }, this.revealDurationMs);

    this.emit({ type: 'reveal', message: reveal });
    this.emit({ type: 'phase' });
  }

  private advanceAfterReveal(): void {
    this.clearTimer();
    const next = this.questionIndex + 1;
    if (next < this.playQuestions.length) {
      this.enterScoreboard(next);
      return;
    }
    this.enterFinished();
  }

  private advanceAfterFibReveal(): void {
    this.clearTimer();
    const next = this.questionIndex + 1;
    if (next < this.playFibbageQuestions.length) {
      this.enterScoreboard(next);
      return;
    }
    this.enterFinished();
  }

  /** A 6 s scoreboard between the reveal and the next question. */
  private enterScoreboard(nextIndex: number): void {
    this.phaseValue = 'scoreboard';
    this.openQuestion = null;
    this.reveal = null;
    this.openLie = null;
    this.openVote = null;
    this.fibReveal = null;
    // B004: the frame carries the server deadline, so a reconnecting TV shows the time left.
    const endsAt = this.clock.now() + this.scoreboardDurationMs;
    const message = this.buildScoreboard(endsAt);
    this.lastScoreboard = message;
    this.emit({ type: 'phase' });
    this.emit({ type: 'scoreboard', message });
    this.timer = this.clock.setTimer(() => {
      this.timer = null;
      if (this.disposed) return;
      if (this.phaseValue === 'scoreboard') this.openNextQuestion(nextIndex);
    }, this.scoreboardDurationMs);
  }

  /** Final standings shown as the podium; the room waits here for the host. */
  private enterFinished(): void {
    this.phaseValue = 'finished';
    this.openQuestion = null;
    this.reveal = null;
    this.openLie = null;
    this.openVote = null;
    this.fibReveal = null;
    const message = this.buildScoreboard(null);
    this.lastScoreboard = message;
    // B006: the final standings land before the phase frame, so the clients repaint the
    // podium with the real scores instead of flashing the previous scoreboard.
    this.emit({ type: 'scoreboard', message });
    this.emit({ type: 'phase' });
  }

  private openNextQuestion(index: number): void {
    if (this.mode === 'fibbage') this.openLieAt(index);
    else this.openQuestionAt(index);
  }

  /** Opens a fibbage `lie` phase: prompt with the blank, `durationMs` to type a lie. */
  private openLieAt(index: number): void {
    const source = this.playFibbageQuestions[index];
    if (source === undefined) return;

    this.rememberQuestion(source.id);
    this.clearTimer();
    // S20: an image fibbage question waits for the TV's `imageReady`; the timer is not
    // running yet. A malformed media block never reaches here (parseFibbageQuestion).
    const imageUrl = source.imageUrl;
    const awaitingImage = imageUrl !== undefined;
    const imageFields =
      imageUrl === undefined
        ? {}
        : {
            imageUrl,
            ...(source.imageAlt === undefined ? {} : { imageAlt: source.imageAlt }),
          };
    const endsAt = awaitingImage ? null : this.clock.now() + this.questionDurationMs;
    const message: LieMessage = {
      type: 'lie',
      index,
      total: this.playFibbageQuestions.length,
      prompt: source.prompt,
      endsAt,
      ...imageFields,
    };
    this.questionIndex = index;
    const open: OpenLie = {
      index,
      prompt: source.prompt,
      answers: [...source.answers],
      endsAt,
      ...imageFields,
      message,
      lies: new Map(),
    };
    this.openLie = open;
    this.openQuestion = null;
    this.reveal = null;
    this.openVote = null;
    this.fibReveal = null;
    this.phaseValue = 'lie';
    if (awaitingImage) {
      // Fallback (S20): start the lie timer when no `imageReady` arrives in time.
      this.timer = this.clock.setTimer(() => {
        this.timer = null;
        if (this.disposed) return;
        const current = this.openLie;
        if (this.phaseValue !== 'lie' || current === null) return;
        if (current.index !== index || current.endsAt !== null) return;
        this.startLieTimer(current, true);
      }, this.imageReadyTimeoutMs);
    } else {
      this.startLieTimer(open, false);
    }

    this.emit({ type: 'lie', message });
    this.emit({ type: 'phase' });
  }

  /**
   * Starts the lie window of the open fibbage question (S20): `endsAt = now + durationMs`
   * and one deadline timer. `announce` adds the `questionReady` frame of image questions.
   */
  private startLieTimer(open: OpenLie, announce: boolean): void {
    this.clearTimer();
    const index = open.index;
    const endsAt = this.clock.now() + this.questionDurationMs;
    open.endsAt = endsAt;
    // A TV that reconnects during the lie reads the running deadline off the same frame.
    open.message.endsAt = endsAt;
    this.timer = this.clock.setTimer(() => {
      this.timer = null;
      if (this.disposed) return;
      if (this.phaseValue === 'lie' && this.openLie?.index === index) this.endLie();
    }, this.questionDurationMs);
    if (!announce) return;
    const ready: QuestionReadyMessage = { type: 'questionReady', index, endsAt };
    this.emit({ type: 'questionReady', message: ready });
  }

  /** Builds the shuffled, anonymous vote options from the truth plus every submitted lie. */
  private buildVoteOptions(open: OpenLie): VoteOption[] {
    const truthText = open.answers[0] ?? '';
    const truthKey = lieKey(truthText);
    const truthOption: VoteOption = { text: truthText, isTruth: true, authors: [] };
    const lieOptions: VoteOption[] = [];
    const byKey = new Map<string, VoteOption>();
    for (const [playerId, text] of open.lies) {
      if (!this.participants.has(playerId)) continue;
      const key = lieKey(text);
      const existing = byKey.get(key);
      if (existing !== undefined) {
        existing.authors.push(playerId);
        continue;
      }
      // Defensive: submitLie already rejects a lie equal to any accepted truth.
      if (key === truthKey) continue;
      const option: VoteOption = { text, isTruth: false, authors: [playerId] };
      byKey.set(key, option);
      lieOptions.push(option);
    }
    return shuffleList([truthOption, ...lieOptions], this.random);
  }

  private endLie(): void {
    const open = this.openLie;
    if (this.phaseValue !== 'lie' || open === null) return;

    this.clearTimer();
    const options = this.buildVoteOptions(open);
    const endsAt = this.clock.now() + this.questionDurationMs;
    const message: VoteMessage = {
      type: 'vote',
      index: open.index,
      total: this.playFibbageQuestions.length,
      prompt: open.prompt,
      options: options.map((option) => option.text),
      endsAt,
      // S20: the TV keeps showing the image during the vote.
      ...(open.imageUrl === undefined ? {} : { imageUrl: open.imageUrl }),
      ...(open.imageAlt === undefined ? {} : { imageAlt: open.imageAlt }),
    };
    this.openVote = {
      index: open.index,
      prompt: open.prompt,
      endsAt,
      options,
      truthText: open.answers[0] ?? '',
      ...(open.imageUrl === undefined ? {} : { imageUrl: open.imageUrl }),
      ...(open.imageAlt === undefined ? {} : { imageAlt: open.imageAlt }),
      message,
      votes: new Map(),
    };
    this.openLie = null;
    this.phaseValue = 'vote';
    this.timer = this.clock.setTimer(() => {
      this.timer = null;
      if (this.disposed) return;
      if (this.phaseValue === 'vote' && this.openVote?.index === open.index) this.endVote();
    }, this.questionDurationMs);

    this.emit({ type: 'vote', message });
    this.emit({ type: 'phase' });
  }

  private endVote(): void {
    const open = this.openVote;
    if (this.phaseValue !== 'vote' || open === null) return;

    this.clearTimer();
    const truthIndex = open.options.findIndex((option) => option.isTruth);
    const points: Record<string, number> = {};
    for (const playerId of this.scores.keys()) points[playerId] = 0;

    // Votes of players who left the roster or the game no longer count.
    const votes = new Map<string, number>();
    for (const [playerId, optionId] of open.votes) {
      if (Object.hasOwn(points, playerId)) votes.set(playerId, optionId);
    }
    const counts = open.options.map(() => 0);
    for (const optionId of votes.values()) {
      counts[optionId] = (counts[optionId] ?? 0) + 1;
    }
    // B012: a round with no lie at all pays no truth bonus; the truth option stays
    // votable and the reveal still shows its votes.
    const hasLie = open.options.some((option) => !option.isTruth);
    if (hasLie) {
      for (const [playerId, optionId] of votes) {
        if (optionId === truthIndex) {
          points[playerId] = (points[playerId] ?? 0) + FIBGAGE_TRUTH_POINTS;
        }
      }
    }
    // Every author of a merged lie gets +500 for each vote the merged lie received.
    open.options.forEach((option, optionId) => {
      if (option.isTruth) return;
      const voteCount = counts[optionId] ?? 0;
      if (voteCount === 0) return;
      for (const author of option.authors) {
        if (!Object.hasOwn(points, author)) continue;
        points[author] = (points[author] ?? 0) + FIBGAGE_LIE_VOTE_POINTS * voteCount;
      }
    });
    for (const [playerId, delta] of Object.entries(points)) {
      if (delta > 0) this.scores.set(playerId, this.scoreOf(playerId) + delta);
    }

    const options: FibRevealOption[] = open.options.map((option, optionId) => {
      const authorNickname = option.isTruth
        ? null
        : option.authors
            .map((playerId) => this.roster.get(playerId)?.nickname ?? '')
            .filter((nickname) => nickname !== '')
            .join(', ') || null;
      return {
        text: option.text,
        votes: counts[optionId] ?? 0,
        isTruth: option.isTruth,
        authorNickname,
      };
    });
    const message: FibRevealMessage = {
      type: 'fibreveal',
      index: open.index,
      prompt: open.prompt,
      options,
      points,
      // S20: the TV keeps showing the image during the fibreveal.
      ...(open.imageUrl === undefined ? {} : { imageUrl: open.imageUrl }),
      ...(open.imageAlt === undefined ? {} : { imageAlt: open.imageAlt }),
    };
    this.fibReveal = {
      message,
      truthIndex,
      truthText: open.truthText,
      votes,
    };
    this.openVote = null;
    this.phaseValue = 'fibreveal';
    this.timer = this.clock.setTimer(() => {
      this.timer = null;
      if (this.disposed) return;
      if (this.phaseValue === 'fibreveal') this.advanceAfterFibReveal();
    }, this.fibRevealDurationMs);

    this.emit({ type: 'fibreveal', message });
    this.emit({ type: 'phase' });
  }

  /**
   * Moves the previous ranks of a player who left the roster. Every player who was below
   * them moves up one rank, so a removal never shows as an earned rank change (B009).
   */
  private forgetPreviousRank(playerId: string): void {
    if (this.previousRanks === null) return;
    const removed = this.previousRanks.get(playerId);
    this.previousRanks.delete(playerId);
    if (removed === undefined) return;
    for (const [otherId, rank] of this.previousRanks) {
      if (rank > removed) this.previousRanks.set(otherId, rank - 1);
    }
  }

  /**
   * Standings of the participants: score descending, ties broken by number ascending.
   * Rank is 1 + the count of strictly higher scores, so ties share a rank and the next
   * player skips ahead. `deltaRank` compares with the previous scoreboard; 0 before the
   * first one. `endsAt` is the scoreboard countdown deadline (B004), null at `finished`.
   */
  private buildScoreboard(endsAt: number | null): ScoreboardMessage {
    const rows = [...this.participants]
      .map((playerId) => {
        const entry = this.roster.get(playerId);
        return {
          playerId,
          number: entry?.number ?? 0,
          nickname: entry?.nickname ?? '',
          score: this.scoreOf(playerId),
        };
      })
      .sort((left, right) => right.score - left.score || left.number - right.number);

    const ranks = new Map<string, number>();
    for (const row of rows) {
      const higher = rows.filter((other) => other.score > row.score).length;
      ranks.set(row.playerId, 1 + higher);
    }

    const standings: StandingEntry[] = rows.map((row) => {
      const rank = ranks.get(row.playerId) ?? 1;
      const previous = this.previousRanks?.get(row.playerId);
      return { ...row, deltaRank: previous === undefined ? 0 : previous - rank };
    });
    this.previousRanks = ranks;
    return { type: 'scoreboard', standings, endsAt };
  }

  /** The question ends early only when at least one participant is connected and all answered. */
  private allConnectedAnswered(): boolean {
    const open = this.openQuestion;
    if (open === null || this.connected.size === 0) return false;
    for (const playerId of this.connected) {
      if (!open.answers.has(playerId)) return false;
    }
    return true;
  }

  /** `lie` ends early once every connected participant has submitted a lie (S09). */
  private allConnectedSubmitted(): boolean {
    const open = this.openLie;
    if (open === null || this.connected.size === 0) return false;
    for (const playerId of this.connected) {
      if (!open.lies.has(playerId)) return false;
    }
    return true;
  }

  /** `vote` ends early once every connected participant has voted (S09). */
  private allConnectedVoted(): boolean {
    const open = this.openVote;
    if (open === null || this.connected.size === 0) return false;
    for (const playerId of this.connected) {
      if (!open.votes.has(playerId)) return false;
    }
    return true;
  }

  /**
   * `answered` counts every accepted answer this question (a player who dropped after
   * answering keeps it); `total` is every connected or already answered participant, so
   * K never exceeds N. Spectators are in neither. `answeredIds` names only the connected
   * participants who answered, so the TV can light one chip per player (S07).
   */
  private buildProgress(): ProgressMessage {
    const open = this.openQuestion;
    const answered = open === null ? [] : [...open.answers.keys()];
    const answeredIds = answered.filter((playerId) => this.connected.has(playerId));
    const participants = new Set<string>([...this.connected, ...answered]);
    return {
      type: 'progress',
      answered: answered.length,
      total: participants.size,
      answeredIds,
    };
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    this.clock.clearTimer(this.timer);
    this.timer = null;
  }

  private emit(event: GameEvent): void {
    if (this.disposed) return;
    this.onEvent(event);
  }
}

// Pure classic-round state machine (S04): no sockets, no timers of its own, no fs.
// The clock (now + timer callbacks) and the random source are injected so tests can
// drive the round directly; the registry wires the emitted events to WebSocket frames.

import {
  QUESTION_DURATION_MS,
  REVEAL_DURATION_MS,
  type GamePhase,
  type ProgressMessage,
  type QuestionMessage,
  type QuestionType,
  type RevealMessage,
} from '../shared/protocol.js';

export const MIN_CORRECT_POINTS = 500;
export const MAX_CORRECT_POINTS = 1000;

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
  type: QuestionType;
  prompt: string;
  answers: string[];
  choices: string[];
}

/** The part of a question pack the classic selection reads. */
export interface QuestionPackSource {
  questions: readonly unknown[];
}

interface OpenQuestion {
  index: number;
  choices: string[];
  correctIndex: number;
  endsAt: number;
  message: QuestionMessage;
  answers: Map<string, AcceptedAnswer>;
}

interface AcceptedAnswer {
  choice: number;
  answeredAt: number;
  points: number;
}

export interface GamePlayerState {
  playerId: string;
  connected: boolean;
}

export type GameEvent =
  | { type: 'question'; message: QuestionMessage }
  | { type: 'progress'; message: ProgressMessage }
  | { type: 'reveal'; message: RevealMessage }
  /** Phase or scores changed: the registry rebroadcasts `room` (it carries `phase`). */
  | { type: 'phase' };

export interface GameOptions {
  questions: readonly ClassicQuestion[];
  clock?: GameClock;
  random?: () => number;
  questionDurationMs?: number;
  revealDurationMs?: number;
  onEvent?: (event: GameEvent) => void;
}

/** Pick the scores `500..1000` from the time left when the answer was accepted. */
export function scoreForAnswer(answeredAt: number, endsAt: number, durationMs: number): number {
  const remaining = Math.max(0, endsAt - answeredAt);
  if (durationMs <= 0) return MAX_CORRECT_POINTS;
  const bonus = Math.round((MAX_CORRECT_POINTS - MIN_CORRECT_POINTS) * (remaining / durationMs));
  return MIN_CORRECT_POINTS + Math.min(MAX_CORRECT_POINTS - MIN_CORRECT_POINTS, Math.max(0, bonus));
}

function parseClassicQuestion(raw: unknown): ClassicQuestion | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const question = raw as Record<string, unknown>;
  if (question.type !== 'multiple_choice' && question.type !== 'true_false') return null;
  if (typeof question.id !== 'string' || question.id === '') return null;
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
  return {
    id: question.id,
    type: question.type,
    prompt: question.prompt,
    answers,
    choices: question.choices,
  };
}

/**
 * Classic question set: every `multiple_choice` and `true_false` question of every loaded
 * pack, in pack order. Fibbage questions and malformed classic entries are skipped.
 */
export function selectClassicQuestions(sources: readonly QuestionPackSource[]): ClassicQuestion[] {
  const selected: ClassicQuestion[] = [];
  for (const source of sources) {
    for (const raw of source.questions) {
      const question = parseClassicQuestion(raw);
      if (question !== null) selected.push(question);
    }
  }
  return selected;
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
  private readonly questions: readonly ClassicQuestion[];
  private readonly clock: GameClock;
  private readonly random: () => number;
  private readonly questionDurationMs: number;
  private readonly revealDurationMs: number;
  private readonly onEvent: (event: GameEvent) => void;

  private phaseValue: GamePhase = 'lobby';
  private questionIndex = -1;
  private openQuestion: OpenQuestion | null = null;
  private reveal: RevealMessage | null = null;
  private readonly scores = new Map<string, number>();
  private readonly connected = new Set<string>();
  private timer: unknown = null;
  private disposed = false;

  constructor(options: GameOptions) {
    this.questions = options.questions;
    this.clock = options.clock ?? systemClock;
    this.random = options.random ?? Math.random;
    this.questionDurationMs = options.questionDurationMs ?? QUESTION_DURATION_MS;
    this.revealDurationMs = options.revealDurationMs ?? REVEAL_DURATION_MS;
    this.onEvent = options.onEvent ?? (() => {});
  }

  get phase(): GamePhase {
    return this.phaseValue;
  }

  get questionCount(): number {
    return this.questions.length;
  }

  /** The open question for a TV that (re)connects mid-question; null in other phases. */
  get currentQuestion(): QuestionMessage | null {
    if (this.phaseValue !== 'question') return null;
    return this.openQuestion?.message ?? null;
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

  scoreOf(playerId: string): number {
    return this.scores.get(playerId) ?? 0;
  }

  hasAnswered(playerId: string): boolean {
    return this.openQuestion?.answers.has(playerId) ?? false;
  }

  /** Keeps the connected set and the score table in step with the room's players. */
  syncPlayers(players: readonly GamePlayerState[]): void {
    const nextConnected = new Set<string>();
    const onRoster = new Set<string>();
    for (const player of players) {
      onRoster.add(player.playerId);
      if (!this.scores.has(player.playerId)) this.scores.set(player.playerId, 0);
      if (player.connected) nextConnected.add(player.playerId);
    }
    // A player who left the roster is dropped from the score table and the reveal points.
    for (const playerId of [...this.scores.keys()]) {
      if (!onRoster.has(playerId)) this.scores.delete(playerId);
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
    }
  }

  /** Opens the first question. Returns false when not in `lobby` or there is nothing to play. */
  start(): boolean {
    if (this.phaseValue !== 'lobby') return false;
    if (this.questions.length === 0) return false;
    this.openQuestionAt(0);
    return true;
  }

  /**
   * Accepts the first answer per player while the question is open. Invalid, late and
   * duplicate answers are ignored silently: no score change, no event, `false`.
   */
  submitAnswer(playerId: string, index: unknown, choice: unknown): boolean {
    const open = this.openQuestion;
    if (this.phaseValue !== 'question' || open === null) return false;
    if (typeof index !== 'number' || !Number.isInteger(index) || index !== open.index) return false;
    if (typeof choice !== 'number' || !Number.isInteger(choice)) return false;
    if (choice < 0 || choice >= open.choices.length) return false;
    if (open.answers.has(playerId)) return false;
    const answeredAt = this.clock.now();
    if (answeredAt > open.endsAt) return false;

    const points =
      choice === open.correctIndex
        ? scoreForAnswer(answeredAt, open.endsAt, this.questionDurationMs)
        : 0;
    open.answers.set(playerId, { choice, answeredAt, points });
    if (!this.scores.has(playerId)) this.scores.set(playerId, 0);
    if (points > 0) this.scores.set(playerId, this.scoreOf(playerId) + points);

    this.emit({ type: 'progress', message: this.buildProgress() });
    if (this.allConnectedAnswered()) this.endQuestion();
    return true;
  }

  /** Cancels pending timers when the room is deleted. */
  dispose(): void {
    this.disposed = true;
    this.clearTimer();
  }

  // Internals -------------------------------------------------------------

  private openQuestionAt(index: number): void {
    const source = this.questions[index];
    if (source === undefined) return;

    this.clearTimer();
    const { choices, correctIndex } = shuffleChoices(source, this.random);
    const endsAt = this.clock.now() + this.questionDurationMs;
    const message: QuestionMessage = {
      type: 'question',
      index,
      total: this.questions.length,
      questionType: source.type,
      prompt: source.prompt,
      choices,
      endsAt,
    };
    this.questionIndex = index;
    this.openQuestion = { index, choices, correctIndex, endsAt, message, answers: new Map() };
    this.reveal = null;
    this.phaseValue = 'question';
    this.timer = this.clock.setTimer(() => {
      this.timer = null;
      if (this.disposed) return;
      if (this.phaseValue === 'question' && this.openQuestion?.index === index) this.endQuestion();
    }, this.questionDurationMs);

    this.emit({ type: 'question', message });
    this.emit({ type: 'progress', message: this.buildProgress() });
    this.emit({ type: 'phase' });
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

    const reveal: RevealMessage = {
      type: 'reveal',
      index: open.index,
      correctIndex: open.correctIndex,
      choices: open.choices,
      counts,
      points,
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
    if (next < this.questions.length) {
      this.openQuestionAt(next);
      return;
    }
    this.phaseValue = 'finished';
    this.openQuestion = null;
    this.reveal = null;
    this.emit({ type: 'phase' });
  }

  /** The question ends early only when at least one player is connected and all answered. */
  private allConnectedAnswered(): boolean {
    const open = this.openQuestion;
    if (open === null || this.connected.size === 0) return false;
    for (const playerId of this.connected) {
      if (!open.answers.has(playerId)) return false;
    }
    return true;
  }

  /**
   * `answered` counts every accepted answer this question (a player who dropped after
   * answering keeps it); `total` is everyone connected or already answered, so K never
   * exceeds N.
   */
  private buildProgress(): ProgressMessage {
    const open = this.openQuestion;
    const answeredIds = open === null ? [] : [...open.answers.keys()];
    const participants = new Set<string>([...this.connected, ...answeredIds]);
    return {
      type: 'progress',
      answered: answeredIds.length,
      total: participants.size,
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

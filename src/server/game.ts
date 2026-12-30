// Pure classic-round state machine (S04, S05): no sockets, no timers of its own, no fs.
// The clock (now + timer callbacks) and the random source are injected so tests can
// drive the round directly; the registry wires the emitted events to WebSocket frames.

import {
  QUESTION_DURATION_MS,
  REVEAL_DURATION_MS,
  SCOREBOARD_DURATION_MS,
  type GamePhase,
  type ProgressMessage,
  type QuestionMessage,
  type QuestionType,
  type RevealMessage,
  type ScoreboardMessage,
  type StandingEntry,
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
  | { type: 'progress'; message: ProgressMessage }
  | { type: 'reveal'; message: RevealMessage }
  | { type: 'scoreboard'; message: ScoreboardMessage }
  /** Phase or scores changed: the registry rebroadcasts `room` (it carries `phase`). */
  | { type: 'phase' };

export interface GameOptions {
  questions: readonly ClassicQuestion[];
  clock?: GameClock;
  random?: () => number;
  questionDurationMs?: number;
  revealDurationMs?: number;
  scoreboardDurationMs?: number;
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
  private readonly scoreboardDurationMs: number;
  private readonly onEvent: (event: GameEvent) => void;

  private phaseValue: GamePhase = 'lobby';
  private questionIndex = -1;
  private openQuestion: OpenQuestion | null = null;
  private reveal: RevealMessage | null = null;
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
  private timer: unknown = null;
  private disposed = false;

  constructor(options: GameOptions) {
    this.questions = options.questions;
    this.clock = options.clock ?? systemClock;
    this.random = options.random ?? Math.random;
    this.questionDurationMs = options.questionDurationMs ?? QUESTION_DURATION_MS;
    this.revealDurationMs = options.revealDurationMs ?? REVEAL_DURATION_MS;
    this.scoreboardDurationMs = options.scoreboardDurationMs ?? SCOREBOARD_DURATION_MS;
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
    }

    // New roster members join the game only between games; during a run they spectate.
    const acceptingPlayers = this.phaseValue === 'lobby' || this.phaseValue === 'finished';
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
    }
  }

  /** Opens the first question. Returns false when not in `lobby` or there is nothing to play. */
  start(): boolean {
    if (this.phaseValue !== 'lobby') return false;
    if (this.questions.length === 0) return false;
    // Everyone in the lobby at start plays; late joiners spectate until the next game.
    for (const playerId of this.roster.keys()) {
      this.participants.add(playerId);
      if (!this.scores.has(playerId)) this.scores.set(playerId, 0);
    }
    this.lastScoreboard = null;
    this.previousRanks = null;
    this.openQuestionAt(0);
    return true;
  }

  /**
   * Host action at `finished`: zeroes the scores, keeps every player and their identity,
   * lets the spectators of the old game in, and returns the room to `lobby`.
   */
  playAgain(): boolean {
    if (this.phaseValue !== 'finished') return false;
    this.clearTimer();
    this.phaseValue = 'lobby';
    this.questionIndex = -1;
    this.openQuestion = null;
    this.reveal = null;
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
    const message = this.buildScoreboard();
    this.lastScoreboard = message;
    this.emit({ type: 'phase' });
    this.emit({ type: 'scoreboard', message });
    this.timer = this.clock.setTimer(() => {
      this.timer = null;
      if (this.disposed) return;
      if (this.phaseValue === 'scoreboard') this.openQuestionAt(nextIndex);
    }, this.scoreboardDurationMs);
  }

  /** Final standings shown as the podium; the room waits here for the host. */
  private enterFinished(): void {
    this.phaseValue = 'finished';
    this.openQuestion = null;
    this.reveal = null;
    const message = this.buildScoreboard();
    this.lastScoreboard = message;
    this.emit({ type: 'phase' });
    this.emit({ type: 'scoreboard', message });
  }

  /**
   * Standings of the participants: score descending, ties broken by number ascending.
   * Rank is 1 + the count of strictly higher scores, so ties share a rank and the next
   * player skips ahead. `deltaRank` compares with the previous scoreboard; 0 before the
   * first one.
   */
  private buildScoreboard(): ScoreboardMessage {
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
    return { type: 'scoreboard', standings };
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

  /**
   * `answered` counts every accepted answer this question (a player who dropped after
   * answering keeps it); `total` is every connected or already answered participant, so
   * K never exceeds N. Spectators are in neither.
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

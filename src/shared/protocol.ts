// WebSocket protocol shared by the server and both browser views (S03, S04, S07, S09).
// One JSON object per text frame: { "type": "...", ...fields }.

export const MAX_PLAYERS = 15;
export const NICKNAME_MAX_LENGTH = 20;
export const MAX_LIE_LENGTH = 80;

// Round timings (server authority; the TV uses the duration for its ring only).
// The host picks the round duration from this list in the lobby (S07).
export const QUESTION_DURATIONS_MS = [10_000, 20_000, 30_000, 45_000] as const;
export type QuestionDurationMs = (typeof QUESTION_DURATIONS_MS)[number];
export const QUESTION_DURATION_MS = 20_000;
export const REVEAL_DURATION_MS = 5_000;
export const SCOREBOARD_DURATION_MS = 6_000;
// Fibbage reveal is fixed at 8 s, whatever the host's round duration (S09).
export const FIBREVEAL_DURATION_MS = 8_000;
// Image questions (S13, D033): the server starts the round timer on its own when the TV
// has not reported the image loaded and painted within this long.
export const IMAGE_READY_TIMEOUT_MS = 12_000;

// Five hues in the R5 palette; colour is always paired with a shape and a number badge.
export const PLAYER_HUES = ['#6C4CE0', '#35C6E8', '#2FBF71', '#E4572E', '#FFC145'] as const;

export type PlayerShape = 'circle' | 'square' | 'triangle';

/**
 * Room phases. Classic: lobby -> question -> reveal -> scoreboard -> ... -> finished.
 * Fibbage (S09): lobby -> lie -> vote -> fibreveal -> scoreboard -> ... -> finished.
 */
export type GamePhase =
  | 'lobby'
  | 'question'
  | 'reveal'
  | 'lie'
  | 'vote'
  | 'fibreveal'
  | 'scoreboard'
  | 'finished';

/** The two game modes; the lobby defaults to `classic` (S09). */
export type GameMode = 'classic' | 'fibbage';

/**
 * Question types in a pack (D016). Classic plays multiple_choice, true_false and image
 * (S13); fibbage plays the fibbage type only.
 */
export type QuestionType = 'multiple_choice' | 'true_false' | 'fibbage' | 'image';

export type ErrorCode =
  | 'bad_code'
  | 'bad_nickname'
  | 'name_taken'
  | 'room_full'
  | 'room_not_found'
  | 'bad_message'
  | 'no_questions'
  | 'lie_is_truth';

/** One player as both screens render them. Tokens never leave the server. */
export interface PlayerView {
  playerId: string;
  number: number;
  nickname: string;
  color: string;
  shape: PlayerShape;
  score: number;
  connected: boolean;
}

// Phone -> server ---------------------------------------------------------

export interface JoinRequest {
  type: 'join';
  code: string;
  nickname: string;
  token?: string;
}

export interface UpdateNicknameRequest {
  type: 'updateNickname';
  nickname: string;
}

export interface LeaveRequest {
  type: 'leave';
}

/** `choice` is a 0-based index into the shuffled `choices` of question `index`. */
export interface AnswerRequest {
  type: 'answer';
  index: number;
  choice: number;
}

/** Phone -> server in `lie` (S09): the player's typed lie for question `index`. */
export interface LieRequest {
  type: 'lie';
  index: number;
  text: string;
}

/** Phone -> server in `vote` (S09): a 0-based index into the shuffled `options`. */
export interface VoteRequest {
  type: 'vote';
  index: number;
  optionId: number;
}

// TV -> server ------------------------------------------------------------

export interface HostRequest {
  type: 'host';
}

/**
 * Host -> server in `lobby` (S07, S09). `durationMs` must be one of QUESTION_DURATIONS_MS
 * (missing -> 20000); `categories` are pack category slugs (missing or empty = all);
 * `mode` is `classic` (missing) or `fibbage`. The server drops the frame on any other value.
 */
export interface StartGameRequest {
  type: 'startGame';
  mode?: GameMode;
  durationMs?: QuestionDurationMs;
  categories?: string[];
}

/** Only valid from a host socket in `finished`; ignored otherwise. */
export interface PlayAgainRequest {
  type: 'playAgain';
}

/**
 * TV -> server (S13, D033): the image of the open question `index` is loaded and painted,
 * so the round timer may start. `failed: true` means the image could not be loaded; the
 * server starts the timer anyway. Only a host socket counts, and only for the open index.
 */
export interface ImageReadyRequest {
  type: 'imageReady';
  index: number;
  failed?: boolean;
}

export type ClientMessage =
  | JoinRequest
  | UpdateNicknameRequest
  | LeaveRequest
  | AnswerRequest
  | LieRequest
  | VoteRequest
  | HostRequest
  | StartGameRequest
  | PlayAgainRequest
  | ImageReadyRequest;

// Server -> phone ---------------------------------------------------------

export interface JoinedMessage {
  type: 'joined';
  playerId: string;
  token: string;
  color: string;
  shape: PlayerShape;
  number: number;
}

export interface PhoneRoomMessage {
  type: 'room';
  phase: GamePhase;
  code: string;
  players: PlayerView[];
  maxPlayers: number;
  hostConnected: boolean;
}

/**
 * The phone learns only its own result: never the correct index, the counts or the
 * other players' points (S07). `points` is 0 for a wrong or missing answer.
 */
export interface PhoneRevealMessage {
  type: 'reveal';
  index: number;
  correct: boolean;
  points: number;
  /** The correct choice text from the pack, never a player string. */
  correctText: string;
}

// Server -> TV (and shared frames) ----------------------------------------

/** One category of the loaded pack: the slug a question carries and its label. */
export interface CategoryOption {
  slug: string;
  /** Lithuanian label from the pack's `categories` map. */
  label: string;
}

export interface TvRoomMessage {
  type: 'room';
  phase: GamePhase;
  code: string;
  players: PlayerView[];
  maxPlayers: number;
  /** TV only: the pack's categories in pack order, for the lobby checkboxes (S07). */
  categories: CategoryOption[];
}

/**
 * Sent to the TV and to every connected phone when a question opens. For an image
 * question (S13) `endsAt` is null until the TV reports the image painted; the server then
 * starts the timer and sends `questionReady`. The image URL and its alt text are TV-only
 * fields and never travel in a phone frame.
 */
export interface QuestionMessage {
  type: 'question';
  index: number;
  total: number;
  /** The frame discriminator is `type`, so the question kind travels as `questionType`. */
  questionType: QuestionType;
  prompt: string;
  choices: string[];
  /** Numeric once the round timer runs; null while an image question waits for the TV. */
  endsAt: number | null;
  /** TV only: the absolute https URL of the image; missing on every other question. */
  imageUrl?: string;
  /** TV only: Lithuanian alt text from the pack's `media.alt`. */
  imageAlt?: string;
}

/**
 * Sent to the TV and to every participant phone when the round timer of an image question
 * starts (S13): the image arrived on the TV or the server's fallback fired. Phones enable
 * their answer buttons on this frame; the TV starts its ring.
 */
export interface QuestionReadyMessage {
  type: 'questionReady';
  index: number;
  endsAt: number;
}

/** Sent to the TV after every accepted answer. */
export interface ProgressMessage {
  type: 'progress';
  answered: number;
  total: number;
  /** Ids of the connected participants who have answered this question (S07). */
  answeredIds: string[];
}

/** Sent to the TV only: `correctIndex` and `points` must never reach the phones. */
export interface RevealMessage {
  type: 'reveal';
  index: number;
  correctIndex: number;
  choices: string[];
  counts: number[];
  points: Record<string, number>;
  /** TV only: the image of an image question stays on screen during the reveal (S13). */
  imageUrl?: string;
  imageAlt?: string;
}

/** Sent to the TV and to every participant phone when a fibbage `lie` phase opens. */
export interface LieMessage {
  type: 'lie';
  index: number;
  total: number;
  /** The prompt with the `___` blank; phones need it to fill the blank (S09). */
  prompt: string;
  endsAt: number;
}

/**
 * Sent to the TV and to every participant phone when a fibbage `vote` phase opens.
 * `options` are plain texts with no author names, shuffled server-side (S09).
 */
export interface VoteMessage {
  type: 'vote';
  index: number;
  total: number;
  prompt: string;
  options: string[];
  endsAt: number;
}

/** One option of the TV's fibbage reveal; `authorNickname` is null for the truth. */
export interface FibRevealOption {
  text: string;
  votes: number;
  isTruth: boolean;
  authorNickname: string | null;
}

/** Sent to the TV only: votes, truth flag, authors and the points delta map (S09). */
export interface FibRevealMessage {
  type: 'fibreveal';
  index: number;
  prompt: string;
  options: FibRevealOption[];
  points: Record<string, number>;
}

/**
 * Sent to one phone only: its own fibbage result, never author names, other players'
 * points or the options of the TV frame (S09).
 */
export interface PhoneFibRevealMessage {
  type: 'fibreveal';
  index: number;
  correct: boolean;
  points: number;
  /** The truth text from the pack, never a player string. */
  truthText: string;
}

/** One row of the scoreboard, sorted by score descending then number ascending. */
export interface StandingEntry {
  playerId: string;
  number: number;
  nickname: string;
  score: number;
  /** Previous rank minus current rank: positive moved up, negative down, 0 unchanged. */
  deltaRank: number;
}

/** Sent to the TV and to every connected phone at `scoreboard` and at `finished`. */
export interface ScoreboardMessage {
  type: 'scoreboard';
  standings: StandingEntry[];
}

export interface ErrorMessage {
  type: 'error';
  code: ErrorCode;
}

export type ServerMessage =
  | JoinedMessage
  | PhoneRoomMessage
  | TvRoomMessage
  | PhoneRevealMessage
  | QuestionMessage
  | QuestionReadyMessage
  | ProgressMessage
  | RevealMessage
  | LieMessage
  | VoteMessage
  | FibRevealMessage
  | PhoneFibRevealMessage
  | ScoreboardMessage
  | ErrorMessage;

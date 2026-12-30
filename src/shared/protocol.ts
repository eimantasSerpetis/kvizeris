// WebSocket protocol shared by the server and both browser views (S03, S04).
// One JSON object per text frame: { "type": "...", ...fields }.

export const MAX_PLAYERS = 15;
export const NICKNAME_MAX_LENGTH = 20;

// Classic round timings (server authority; the TV uses the duration for its ring only).
export const QUESTION_DURATION_MS = 20_000;
export const REVEAL_DURATION_MS = 5_000;
export const SCOREBOARD_DURATION_MS = 6_000;

// Five hues in the R5 palette; colour is always paired with a shape and a number badge.
export const PLAYER_HUES = ['#6C4CE0', '#35C6E8', '#2FBF71', '#E4572E', '#FFC145'] as const;

export type PlayerShape = 'circle' | 'square' | 'triangle';

/**
 * Room phases of the classic round loop:
 * lobby -> question -> reveal -> scoreboard -> question ... -> finished.
 */
export type GamePhase = 'lobby' | 'question' | 'reveal' | 'scoreboard' | 'finished';

/** Classic question types (S04); fibbage questions are skipped by the classic set. */
export type QuestionType = 'multiple_choice' | 'true_false';

export type ErrorCode =
  | 'bad_code'
  | 'bad_nickname'
  | 'name_taken'
  | 'room_full'
  | 'room_not_found'
  | 'bad_message'
  | 'no_questions';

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

// TV -> server ------------------------------------------------------------

export interface HostRequest {
  type: 'host';
}

export interface StartGameRequest {
  type: 'startGame';
}

/** Only valid from a host socket in `finished`; ignored otherwise. */
export interface PlayAgainRequest {
  type: 'playAgain';
}

export type ClientMessage =
  | JoinRequest
  | UpdateNicknameRequest
  | LeaveRequest
  | AnswerRequest
  | HostRequest
  | StartGameRequest
  | PlayAgainRequest;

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

/** The phone learns that a question closed but never receives the correct index. */
export interface PhoneRevealMessage {
  type: 'reveal';
  index: number;
}

// Server -> TV (and shared frames) ----------------------------------------

export interface TvRoomMessage {
  type: 'room';
  phase: GamePhase;
  code: string;
  players: PlayerView[];
  maxPlayers: number;
}

/** Sent to the TV and to every connected phone when a question opens. */
export interface QuestionMessage {
  type: 'question';
  index: number;
  total: number;
  /** The frame discriminator is `type`, so the question kind travels as `questionType`. */
  questionType: QuestionType;
  prompt: string;
  choices: string[];
  endsAt: number;
}

/** Sent to the TV after every accepted answer. */
export interface ProgressMessage {
  type: 'progress';
  answered: number;
  total: number;
}

/** Sent to the TV only: `correctIndex` and `points` must never reach the phones. */
export interface RevealMessage {
  type: 'reveal';
  index: number;
  correctIndex: number;
  choices: string[];
  counts: number[];
  points: Record<string, number>;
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
  | ProgressMessage
  | RevealMessage
  | ScoreboardMessage
  | ErrorMessage;

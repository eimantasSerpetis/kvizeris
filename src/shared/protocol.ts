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
/** Question difficulties a pack can carry (D016); the lobby also offers `mixed` (S16). */
export type QuestionDifficulty = 'easy' | 'medium' | 'hard';
/** The lobby's difficulty choice: `mixed` plays every difficulty (S16, D038). */
export type DifficultyChoice = 'mixed' | QuestionDifficulty;
export const DIFFICULTY_CHOICES: readonly DifficultyChoice[] = ['mixed', 'easy', 'medium', 'hard'];
// How many questions a round plays; the host picks one of these in the lobby (S16, D038).
export const QUESTION_COUNTS = [5, 10, 15, 20] as const;
export type QuestionCount = (typeof QUESTION_COUNTS)[number];
export const DEFAULT_QUESTION_COUNT: QuestionCount = 10;
export const REVEAL_DURATION_MS = 5_000;
export const SCOREBOARD_DURATION_MS = 6_000;
// Fibbage reveal is fixed at 8 s, whatever the host's round duration (S09).
export const FIBREVEAL_DURATION_MS = 8_000;
// Image questions (S13, D033): the server starts the round timer on its own when the TV
// has not reported the image loaded and painted within this long.
export const IMAGE_READY_TIMEOUT_MS = 12_000;
// Recent-question memory (S17, D039): each room remembers the ids of its last shown
// questions in memory and excludes them from the next draw. Never sent to clients.
export const RECENT_QUESTION_LIMIT = 20;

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
 * The lobby's starting option values (S18): the TV resets to them after a game and the
 * co-host phone seeds its controls from the same defaults.
 */
export interface LobbyOptions {
  mode: GameMode;
  durationMs: QuestionDurationMs;
  difficulty: DifficultyChoice;
  questionCount: QuestionCount;
}

export const DEFAULT_LOBBY_OPTIONS: LobbyOptions = {
  mode: 'classic',
  durationMs: QUESTION_DURATION_MS,
  difficulty: 'mixed',
  questionCount: DEFAULT_QUESTION_COUNT,
};

/**
 * The room's full lobby selection (S31, D049): the four lobby option values plus the
 * selected pack category slugs. The server stores it as room state, resets it to the
 * defaults (classic, 20000, mixed, 10, every pack category) on return to `lobby` and
 * broadcasts it in `lobbyOptions` to the TV and the co-host phone only.
 */
export interface LobbySelection extends LobbyOptions {
  /** Selected pack category slugs; every category of the pack after a reset. */
  categories: string[];
}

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
  /** True for the room's one co-host (S18, D040); the TV marks the row with it. */
  cohost: boolean;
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
 * Host (or the co-host's socket, S18) -> server in `lobby` (S07, S09). `durationMs` must
 * be one of QUESTION_DURATIONS_MS; `categories` are pack category slugs (empty = all);
 * `mode` is `classic` or `fibbage`; `difficulty` is `mixed` or one of the three
 * difficulties (S16, D038); `questionCount` is one of QUESTION_COUNTS. A missing field
 * takes the room's lobby selection (S31, D049), whose defaults are classic, 20000,
 * mixed, 10 and every pack category. The server drops the frame on any other value.
 */
export interface StartGameRequest {
  type: 'startGame';
  mode?: GameMode;
  durationMs?: QuestionDurationMs;
  difficulty?: DifficultyChoice;
  questionCount?: QuestionCount;
  categories?: string[];
}

/** Valid from a host socket or the co-host's socket in `finished` (S18); ignored otherwise. */
export interface PlayAgainRequest {
  type: 'playAgain';
}

/**
 * TV or co-host phone -> server (S32, D050): stop the running game immediately and return
 * the room to `lobby` with the same room code and the same players. No payload. Accepted
 * in any non-lobby phase from a host socket or the connected co-host's socket; in `lobby`
 * it is a no-op and from any other socket it is ignored.
 */
export interface StopGameRequest {
  type: 'stopGame';
}

/**
 * TV -> server (S33, D051): hard server restart for error recovery. Accepted only from a
 * host socket (the TV); frames from phones, the co-host's phone and unbound sockets are
 * ignored. The server clears every room, spawns a detached replacement of itself with the
 * same arguments and environment and exits; if the spawn fails it logs the error and
 * keeps the current process running. No payload.
 */
export interface RestartServerRequest {
  type: 'restartServer';
}

/**
 * TV or co-host phone -> server in `lobby` (S31, D049): the full lobby selection. Every
 * field is required and validated like `startGame`; an unknown value or a category slug
 * not in the pack drops the frame and the previous selection stays. Only a host socket
 * or the connected co-host's socket counts; every other socket is ignored.
 */
export interface SetLobbyOptionsRequest extends LobbySelection {
  type: 'setLobbyOptions';
}

/**
 * TV -> server (S18, D040): promote one player of the room to co-host, or clear the
 * co-host with `null`. Accepted only from a host socket in `lobby` or `finished`; one
 * co-host per room, so promoting another player replaces the previous one.
 */
export interface SetCohostRequest {
  type: 'setCohost';
  playerId: string | null;
}

/**
 * TV -> server (S13, D033, S20): the image of the open question `index` (classic question
 * or fibbage lie phase) is loaded and painted, so the round timer may start. `failed: true`
 * means the image could not be loaded; the server starts the timer anyway. Only a host
 * socket counts, and only for the open index.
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
  | StopGameRequest
  | RestartServerRequest
  | SetLobbyOptionsRequest
  | SetCohostRequest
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
  /** True only on the co-host's phone (S18); every other phone stays unchanged. */
  youAreCohost: boolean;
  /** Co-host only: the pack's categories for the lobby checkboxes (S18). */
  categories?: CategoryOption[];
  /** Co-host only: the lobby's starting option values (S18). */
  lobbyDefaults?: LobbyOptions;
}

/**
 * Sent to the TV socket and the co-host's phone only (S31, D049): the room's current
 * lobby selection, so both views render the same controls and send the same `startGame`
 * payload. Never sent to any other phone.
 */
export interface LobbyOptionsMessage extends LobbySelection {
  type: 'lobbyOptions';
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
 * Sent to the TV when a question opens (the phone gets `PhoneQuestionMessage`). For an
 * image question (S13) `endsAt` is null until the TV reports the image painted; the server
 * then starts the timer and sends `questionReady`. The image URL and its alt text are
 * TV-only fields and never travel in a phone frame.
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
 * The `question` frame as a phone receives it (S13, S19, D033, D041): the prompt and a
 * boolean image flag, never the image URL, its alt text or the image bytes. The picture
 * itself stays on the TV.
 */
export interface PhoneQuestionMessage {
  type: 'question';
  index: number;
  total: number;
  questionType: QuestionType;
  prompt: string;
  choices: string[];
  /** Numeric once the round timer runs; null while an image question waits for the TV. */
  endsAt: number | null;
  /** True when the question has an image on the TV; the phone shows the hint (S19). */
  hasImage: boolean;
}

/**
 * Sent to the TV and to every participant phone when the round timer of an image question
 * starts (S13, S20): the image arrived on the TV or the server's fallback fired. Phones
 * enable their answer buttons (or lie form) on this frame; the TV starts its ring.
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

/**
 * Sent to the TV and to every participant phone when a fibbage `lie` phase opens. The TV
 * frame of an image fibbage question carries `imageUrl`/`imageAlt` (S20); the phone frame
 * never does and gets `hasImage` instead.
 */
export interface LieMessage {
  type: 'lie';
  index: number;
  total: number;
  /** The prompt with the `___` blank; phones need it to fill the blank (S09). */
  prompt: string;
  /** Numeric once the lie timer runs; null while an image question waits for the TV (S20). */
  endsAt: number | null;
  /** TV only (S20): the absolute https URL of the image; missing on every other question. */
  imageUrl?: string;
  /** TV only (S20): Lithuanian alt text from the pack's `media.alt`. */
  imageAlt?: string;
  /** Phone only (S19, S20): true when the question has an image; the phone shows a hint. */
  hasImage?: boolean;
}

/**
 * Sent to the TV and to every participant phone when a fibbage `vote` phase opens.
 * `options` are plain texts with no author names, shuffled server-side (S09). The TV
 * frame of an image fibbage question carries `imageUrl`/`imageAlt` (S20); the phone
 * frame never does and gets `hasImage` instead.
 */
export interface VoteMessage {
  type: 'vote';
  index: number;
  total: number;
  prompt: string;
  options: string[];
  endsAt: number;
  /** TV only (S20): the absolute https URL of the image; missing on every other question. */
  imageUrl?: string;
  /** TV only (S20): Lithuanian alt text from the pack's `media.alt`. */
  imageAlt?: string;
  /** Phone only (S19, S20): true when the question has an image; the phone shows a hint. */
  hasImage?: boolean;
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
  /** TV only (S20): the image stays on screen during the fibreveal. */
  imageUrl?: string;
  imageAlt?: string;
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
  /**
   * Server time when the next question opens (B004); null at `finished`, where the room
   * waits for the host. A TV that reconnects mid-scoreboard reads the time left off it.
   */
  endsAt: number | null;
}

export interface ErrorMessage {
  type: 'error';
  code: ErrorCode;
}

export type ServerMessage =
  | JoinedMessage
  | PhoneRoomMessage
  | TvRoomMessage
  | LobbyOptionsMessage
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

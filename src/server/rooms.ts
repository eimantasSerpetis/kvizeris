import { randomBytes, randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import {
  DEFAULT_LOBBY_OPTIONS,
  DIFFICULTY_CHOICES,
  MAX_PLAYERS,
  QUESTION_COUNTS,
  QUESTION_DURATIONS_MS,
  type CategoryOption,
  type DifficultyChoice,
  type ErrorCode,
  type FibRevealMessage,
  type GameMode,
  type JoinedMessage,
  type LieMessage,
  type LobbyOptionsMessage,
  type LobbySelection,
  type PhoneFibRevealMessage,
  type PhoneQuestionMessage,
  type PhoneRevealMessage,
  type PhoneRoomMessage,
  type PlayerShape,
  type PlayerView,
  type QuestionCount,
  type QuestionDurationMs,
  type QuestionMessage,
  type QuestionReadyMessage,
  type ScoreboardMessage,
  type TvRoomMessage,
  type VoteMessage,
} from '../shared/protocol.js';
import {
  Game,
  parseStartGameOptions,
  type ClassicQuestion,
  type FibbageQuestion,
  type GameClock,
  type GameEvent,
} from './game.js';
import { identityForNumber } from './identity.js';
import { nicknameKey, normalizeNickname } from './nickname.js';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, generateRoomCode } from './roomCode.js';

// A room outlives its last socket for this long, so a TV or phone reload finds it again.
export const ROOM_IDLE_TIMEOUT_MS = 10 * 60 * 1000;
// A disconnected player keeps their record for as long as the room lives, so a token
// rejoin at any point while the room is alive returns the same player.
export const PLAYER_GRACE_MS = ROOM_IDLE_TIMEOUT_MS;

export interface RoomRegistryOptions {
  questions?: readonly ClassicQuestion[];
  /** Fibbage questions of the loaded packs; missing means fibbage starts with no_questions. */
  fibbageQuestions?: readonly FibbageQuestion[];
  questionDurationMs?: number;
  revealDurationMs?: number;
  fibRevealDurationMs?: number;
  scoreboardDurationMs?: number;
  /** How long an image question waits for the TV's `imageReady` (S13); tests shorten it. */
  imageReadyTimeoutMs?: number;
  /** Clock the games run on (B010); tests inject a manual one. */
  clock?: GameClock;
  /** Random source the games shuffle with (S16, S25); tests inject a seeded one. */
  random?: () => number;
}

interface Player {
  playerId: string;
  token: string;
  nickname: string;
  number: number;
  color: string;
  shape: PlayerShape;
  sockets: Set<WebSocket>;
  expiry: NodeJS.Timeout | null;
  /** When the last socket left, used to pick the oldest ghost for slot reuse. */
  disconnectedAt: number | null;
  /** S18: the room's one co-host; it rides the slot so a reconnect keeps it. */
  cohost: boolean;
}

interface Room {
  code: string;
  players: Player[];
  hosts: Set<WebSocket>;
  idleTimer: NodeJS.Timeout | null;
  game: Game;
  /** S31: the room's lobby selection, reset to the defaults on return to `lobby`. */
  lobbyOptions: LobbySelection;
  /**
   * S31: true once `setLobbyOptions` set the selection. Until then an absent `durationMs`
   * in `startGame` keeps the game's configured default (a test server may inject a short
   * duration that is not one of QUESTION_DURATIONS_MS); after it the lobby state applies.
   * On the default server both are 20000 ms.
   */
  lobbyDurationChosen: boolean;
}

interface PlayerBinding {
  room: Room;
  player: Player;
}

function sendJson(socket: WebSocket, message: unknown): void {
  if (socket.readyState !== WebSocket.OPEN) return;
  try {
    socket.send(JSON.stringify(message));
  } catch {
    // The socket is going away; the close handler cleans up.
  }
}

function normalizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const character of code) {
    if (!ROOM_CODE_ALPHABET.includes(character)) return null;
  }
  return code;
}

/**
 * Validates a `setLobbyOptions` frame (S31, D049). Every field is required and validated
 * under the same rules as `startGame`: mode, duration, difficulty, question count and
 * pack category slugs. Returns null to drop the frame and keep the previous selection;
 * the result lists the categories once each, in pack order.
 */
function parseLobbySelection(
  raw: Record<string, unknown>,
  packSlugs: readonly string[],
): LobbySelection | null {
  let mode: GameMode;
  if (raw.mode === 'classic' || raw.mode === 'fibbage') mode = raw.mode;
  else return null;

  if (typeof raw.durationMs !== 'number') return null;
  if (!(QUESTION_DURATIONS_MS as readonly number[]).includes(raw.durationMs)) return null;

  if (!(DIFFICULTY_CHOICES as readonly unknown[]).includes(raw.difficulty)) return null;
  if (!(QUESTION_COUNTS as readonly unknown[]).includes(raw.questionCount)) return null;

  if (!Array.isArray(raw.categories)) return null;
  const chosen = new Set<string>();
  for (const slug of raw.categories) {
    if (typeof slug !== 'string') return null;
    if (!packSlugs.includes(slug)) return null;
    chosen.add(slug);
  }

  return {
    mode,
    durationMs: raw.durationMs as QuestionDurationMs,
    difficulty: raw.difficulty as DifficultyChoice,
    questionCount: raw.questionCount as QuestionCount,
    categories: packSlugs.filter((slug) => chosen.has(slug)),
  };
}

/**
 * Phones get the prompt and only a boolean image flag (S13, S19, D033, D041): never the
 * image URL, its alt text, the image bytes or the correct index. The picture stays on the TV.
 */
function phoneQuestion(message: QuestionMessage): PhoneQuestionMessage {
  return {
    type: 'question',
    index: message.index,
    total: message.total,
    questionType: message.questionType,
    prompt: message.prompt,
    choices: message.choices,
    endsAt: message.endsAt,
    hasImage: message.imageUrl !== undefined,
  };
}

/**
 * The fibbage `lie` frame as a phone receives it (S20, S19): the prompt and, for an image
 * fibbage question, the boolean `hasImage` hint. The image URL and alt text never travel
 * in a phone frame.
 */
function phoneLie(message: LieMessage): LieMessage {
  return {
    type: 'lie',
    index: message.index,
    total: message.total,
    prompt: message.prompt,
    endsAt: message.endsAt,
    ...(message.imageUrl === undefined ? {} : { hasImage: true }),
  };
}

/**
 * The fibbage `vote` frame as a phone receives it (S20, S19): the prompt, the anonymous
 * options and the boolean `hasImage` hint, never the image URL or its alt text.
 */
function phoneVote(message: VoteMessage): VoteMessage {
  return {
    type: 'vote',
    index: message.index,
    total: message.total,
    prompt: message.prompt,
    options: message.options,
    endsAt: message.endsAt,
    ...(message.imageUrl === undefined ? {} : { hasImage: true }),
  };
}

function playersView(room: Room): PlayerView[] {
  return [...room.players]
    .sort((left, right) => left.number - right.number)
    .map((player) => ({
      playerId: player.playerId,
      number: player.number,
      nickname: player.nickname,
      color: player.color,
      shape: player.shape,
      score: room.game.scoreOf(player.playerId),
      connected: player.sockets.size > 0,
      cohost: player.cohost,
    }));
}

/**
 * The lobby's category checkboxes: every category the loaded classic and fibbage
 * questions use, in pack order, with the Lithuanian label the pack's `categories` map
 * gave it (S07, S09).
 */
function categoryOptions(
  questions: readonly (ClassicQuestion | FibbageQuestion)[],
): CategoryOption[] {
  const labels = new Map<string, string>();
  for (const question of questions) {
    if (!labels.has(question.category)) labels.set(question.category, question.categoryLabel);
  }
  return [...labels].map(([slug, label]) => ({ slug, label }));
}

/**
 * Owns every live room, its players and their sockets. The server is authoritative:
 * the phones only ask to join and answer, and never decide identities, numbers,
 * scores or the player list.
 */
export class RoomRegistry {
  private readonly rooms = new Map<string, Room>();
  private readonly socketRoom = new Map<WebSocket, Room>();
  private readonly socketPlayer = new Map<WebSocket, PlayerBinding>();
  private readonly questions: readonly ClassicQuestion[];
  private readonly fibbageQuestions: readonly FibbageQuestion[];
  private readonly categories: CategoryOption[];
  private readonly questionDurationMs: number | undefined;
  private readonly revealDurationMs: number | undefined;
  private readonly fibRevealDurationMs: number | undefined;
  private readonly scoreboardDurationMs: number | undefined;
  private readonly imageReadyTimeoutMs: number | undefined;
  private readonly clock: GameClock | undefined;
  private readonly random: (() => number) | undefined;

  constructor(options: RoomRegistryOptions = {}) {
    this.questions = options.questions ?? [];
    this.fibbageQuestions = options.fibbageQuestions ?? [];
    // Classic questions come first, then any fibbage-only category in pack order.
    this.categories = categoryOptions([...this.questions, ...this.fibbageQuestions]);
    this.questionDurationMs = options.questionDurationMs;
    this.revealDurationMs = options.revealDurationMs;
    this.fibRevealDurationMs = options.fibRevealDurationMs;
    this.scoreboardDurationMs = options.scoreboardDurationMs;
    this.imageReadyTimeoutMs = options.imageReadyTimeoutMs;
    this.clock = options.clock;
    this.random = options.random;
  }

  /** Code of the most recently created live room, or null when there is none. */
  activeRoomCode(): string | null {
    const codes = [...this.rooms.keys()];
    return codes.length > 0 ? codes[codes.length - 1] : null;
  }

  /**
   * S33/D051: true only for a TV/host socket of a live room. Phones (including the
   * co-host's phone) and unbound sockets are never hosts.
   */
  isHost(socket: WebSocket): boolean {
    const room = this.socketRoom.get(socket);
    return room !== undefined && room.hosts.has(socket);
  }

  /**
   * S33/D051: a hard restart clears every room, its players and the sockets attached to
   * them, so the replacement process starts with no rooms and a fresh room code (D039).
   * Connected clients see their socket close; the TV reconnects on its own and hosts a
   * new room, while phones must join the new room with its new code.
   */
  clearRooms(): void {
    const sockets = new Set<WebSocket>();
    for (const room of this.rooms.values()) {
      for (const socket of room.hosts) sockets.add(socket);
      for (const player of room.players) {
        for (const socket of player.sockets) sockets.add(socket);
      }
    }
    this.socketRoom.clear();
    this.socketPlayer.clear();
    for (const room of [...this.rooms.values()]) this.deleteRoom(room);
    for (const socket of sockets) {
      try {
        socket.close();
      } catch {
        // The socket is already gone.
      }
    }
  }

  /** A TV socket asks for a room. One host socket owns at most one room. */
  host(socket: WebSocket): void {
    const existing = this.socketRoom.get(socket);
    if (existing !== undefined) {
      // Only a real host socket reconnects; a phone socket's `host` frame does nothing.
      if (existing.hosts.has(socket)) {
        this.sendActiveState(existing, socket);
        this.broadcast(existing);
      }
      return;
    }

    const room = this.latestRoom() ?? this.createRoom();
    this.clearIdleTimer(room);
    this.socketRoom.set(socket, room);
    room.hosts.add(socket);
    this.sendActiveState(room, socket);
    this.broadcast(room);
  }

  /** A phone asks to join a room, optionally with the token of an earlier session. */
  join(socket: WebSocket, fields: { code: unknown; nickname: unknown; token: unknown }): void {
    const code = normalizeRoomCode(fields.code);
    if (code === null) {
      this.sendError(socket, 'bad_code');
      return;
    }

    const nickname = normalizeNickname(fields.nickname);
    if (nickname === null) {
      this.sendError(socket, 'bad_nickname');
      return;
    }

    const room = this.rooms.get(code);
    if (room === undefined) {
      this.sendError(socket, 'room_not_found');
      return;
    }

    const token = typeof fields.token === 'string' && fields.token.length > 0 ? fields.token : null;
    const binding = this.socketPlayer.get(socket);
    const ownPlayer = binding !== undefined && binding.room === room ? binding.player : undefined;
    const returning =
      token !== null ? room.players.find((p) => p.token === token) : ownPlayer;
    let player: Player;

    if (returning !== undefined) {
      const sameName = nicknameKey(returning.nickname) === nicknameKey(nickname);
      const taken = room.players.some(
        (p) => p !== returning && nicknameKey(p.nickname) === nicknameKey(nickname),
      );
      if (taken && !sameName) {
        this.sendError(socket, 'name_taken');
        return;
      }
      returning.nickname = nickname;
      player = returning;
    } else {
      // The cap counts the players in the room right now; a disconnected player keeps
      // their record for a token rejoin but does not hold a slot.
      const connected = room.players.filter((p) => p.sockets.size > 0).length;
      if (connected >= MAX_PLAYERS) {
        this.sendError(socket, 'room_full');
        return;
      }
      if (room.players.some((p) => nicknameKey(p.nickname) === nicknameKey(nickname))) {
        this.sendError(socket, 'name_taken');
        return;
      }
      const created = this.createPlayer(room, nickname);
      if (created === null) {
        this.sendError(socket, 'room_full');
        return;
      }
      player = created;
    }

    // The socket may have been bound to a player in another room: release it first.
    const previousRoom = this.socketRoom.get(socket);
    this.detach(socket, true);
    if (player.expiry !== null) {
      clearTimeout(player.expiry);
      player.expiry = null;
    }
    player.disconnectedAt = null;
    player.sockets.add(socket);
    this.socketRoom.set(socket, room);
    this.socketPlayer.set(socket, { room, player });
    this.clearIdleTimer(room);

    const joined: JoinedMessage = {
      type: 'joined',
      playerId: player.playerId,
      token: player.token,
      color: player.color,
      shape: player.shape,
      number: player.number,
    };
    sendJson(socket, joined);

    if (previousRoom !== undefined && previousRoom !== room) this.syncGame(previousRoom);
    this.syncGame(room);
    // A phone that reloads mid-question gets the open question unless it already answered.
    // A player who joined while the game runs is a spectator and never gets one.
    if (room.game.isParticipant(player.playerId)) {
      const question = room.game.currentQuestion;
      if (question !== null && !room.game.hasAnswered(player.playerId)) {
        sendJson(socket, phoneQuestion(question));
      }
      // A phone that reloads mid-fibbage gets the open prompt (S09) unless it acted.
      const lie = room.game.currentLie;
      if (lie !== null && !room.game.hasSubmittedLie(player.playerId)) {
        sendJson(socket, phoneLie(lie));
      }
      const vote = room.game.currentVote;
      if (vote !== null && !room.game.hasVoted(player.playerId)) {
        sendJson(socket, phoneVote(vote));
      }
      const fibReveal = room.game.phoneFibRevealFor(player.playerId);
      if (fibReveal !== null) sendJson(socket, fibReveal);
    }
    this.broadcast(room);
    const scoreboard = room.game.currentScoreboard;
    if (scoreboard !== null) sendJson(socket, scoreboard);
  }

  updateNickname(socket: WebSocket, rawNickname: unknown): void {
    const binding = this.socketPlayer.get(socket);
    if (binding === undefined) {
      this.sendError(socket, 'room_not_found');
      return;
    }

    const nickname = normalizeNickname(rawNickname);
    if (nickname === null) {
      this.sendError(socket, 'bad_nickname');
      return;
    }

    const { room, player } = binding;
    const taken = room.players.some(
      (p) => p !== player && nicknameKey(p.nickname) === nicknameKey(nickname),
    );
    if (taken) {
      this.sendError(socket, 'name_taken');
      return;
    }

    player.nickname = nickname;
    this.broadcast(room);
  }

  leave(socket: WebSocket): void {
    const binding = this.socketPlayer.get(socket);
    const room = binding?.room ?? this.socketRoom.get(socket);
    if (room === undefined) return;
    this.detach(socket, false);
    this.syncGame(room);
    this.broadcast(room);
    this.scheduleIdleCleanupIfEmpty(room);
  }

  handleClose(socket: WebSocket): void {
    const binding = this.socketPlayer.get(socket);
    const room = binding?.room ?? this.socketRoom.get(socket);
    if (room === undefined) return;
    this.detach(socket, true);
    this.syncGame(room);
    this.broadcast(room);
    this.scheduleIdleCleanupIfEmpty(room);
  }

  /**
   * TV -> server (S18, D040): promote one player of the room to co-host, or clear the
   * co-host with `null`. Accepted only from a host socket of the room in `lobby` or
   * `finished`; any other frame is ignored silently. One co-host per room: promoting a
   * player clears the previous one, and a player who leaves takes the flag with them.
   */
  setCohost(socket: WebSocket, playerId: unknown): void {
    const room = this.socketRoom.get(socket);
    if (room === undefined || !room.hosts.has(socket)) return;
    const phase = room.game.phase;
    if (phase !== 'lobby' && phase !== 'finished') return;
    let target: Player | null = null;
    if (playerId !== null) {
      if (typeof playerId !== 'string') return;
      target = room.players.find((player) => player.playerId === playerId) ?? null;
      if (target === null) return;
    }
    for (const player of room.players) player.cohost = player === target;
    this.broadcast(room);
  }

  /**
   * TV or co-host -> server in `lobby` (S31, D049): stores the full lobby selection and
   * broadcasts `lobbyOptions` to the TV and the co-host's phone only. Ignored from any
   * other socket and outside `lobby`; an invalid value drops the frame and the previous
   * selection stays.
   */
  setLobbyOptions(socket: WebSocket, fields: Record<string, unknown>): void {
    const room = this.socketRoom.get(socket);
    if (room === undefined || !this.mayControlRoom(room, socket)) return;
    if (room.game.phase !== 'lobby') return;
    const selection = parseLobbySelection(
      fields,
      this.categories.map((option) => option.slug),
    );
    if (selection === null) return;
    room.lobbyOptions = selection;
    room.lobbyDurationChosen = true;
    this.sendLobbyOptions(room);
  }

  /**
   * TV -> server: start the run in this host's room with the lobby's options (S07, S16).
   * S18: the co-host's socket is accepted too. Ignored unless the frame comes from the
   * host or co-host in `lobby`; a frame with an invalid option (mode, duration,
   * difficulty, question count, categories) is dropped, and an empty filtered pool
   * answers `no_questions`. S31: a missing field takes the room's lobby selection.
   */
  startGame(socket: WebSocket, fields: Record<string, unknown> = {}): void {
    const room = this.socketRoom.get(socket);
    if (room === undefined || !this.mayControlRoom(room, socket)) return;
    if (room.game.phase !== 'lobby') return;
    const lobby = room.lobbyOptions;
    const options = parseStartGameOptions({
      mode: fields.mode ?? lobby.mode,
      // S31: before the lobby selection was set, a missing duration keeps the game's
      // configured default (equal to the lobby default outside test-tuned servers).
      durationMs:
        fields.durationMs ?? (room.lobbyDurationChosen ? lobby.durationMs : undefined),
      difficulty: fields.difficulty ?? lobby.difficulty,
      questionCount: fields.questionCount ?? lobby.questionCount,
      categories: fields.categories ?? lobby.categories,
    });
    if (options === null) return;
    this.syncGame(room);
    if (!room.game.start(options)) {
      this.sendError(socket, 'no_questions');
    }
  }

  /**
   * TV -> server in `finished`: host socket or the co-host's socket (S18): zeroes scores
   * and returns to `lobby`. S31: the room's lobby selection resets to the defaults too.
   */
  playAgain(socket: WebSocket): void {
    const room = this.socketRoom.get(socket);
    if (room === undefined || !this.mayControlRoom(room, socket)) return;
    if (room.game.phase !== 'finished') return;
    this.syncGame(room);
    room.lobbyOptions = this.defaultLobbySelection();
    room.lobbyDurationChosen = false;
    room.game.playAgain();
  }

  /**
   * TV or co-host -> server (S32, D050): stop the running game at once and return the
   * room to `lobby` with the same code and players. Ignored from any socket that is not
   * a host of the room or its connected co-host; in `lobby` it is a no-op. The lobby
   * selection resets to the defaults (D049) and the recent-questions memory stays
   * (D039).
   */
  stopGame(socket: WebSocket): void {
    const room = this.socketRoom.get(socket);
    if (room === undefined || !this.mayControlRoom(room, socket)) return;
    if (room.game.phase === 'lobby') return;
    this.syncGame(room);
    room.lobbyOptions = this.defaultLobbySelection();
    room.lobbyDurationChosen = false;
    this.clearIdleTimer(room);
    room.game.stop();
  }

  /**
   * TV -> server (S13, D033, S20): the image of the open question or of the open fibbage
   * lie phase is painted (or failed), so the round timer may start. Only a host socket of
   * the room counts and only for the open index; `failed` is an optional boolean (B041)
   * and any other frame is ignored silently, with no error back. The timer starts either way.
   */
  imageReady(socket: WebSocket, index: unknown, failed?: unknown): void {
    const room = this.socketRoom.get(socket);
    if (room === undefined || !room.hosts.has(socket)) return;
    if (failed !== undefined && typeof failed !== 'boolean') return;
    room.game.imageReady(index, failed);
  }

  /** Phone -> server: an answer is validated and scored in the game; bad ones are ignored. */
  answer(socket: WebSocket, index: unknown, choice: unknown): void {
    const binding = this.socketPlayer.get(socket);
    if (binding === undefined) return;
    binding.room.game.submitAnswer(binding.player.playerId, index, choice);
  }

  /** Phone -> server in `lie` (S09): only a truth answer gets an error frame back. */
  lie(socket: WebSocket, index: unknown, text: unknown): void {
    const binding = this.socketPlayer.get(socket);
    if (binding === undefined) return;
    const result = binding.room.game.submitLie(binding.player.playerId, index, text);
    if (result === 'lie_is_truth') this.sendError(socket, 'lie_is_truth');
  }

  /** Phone -> server in `vote` (S09): bad, late, own-lie and duplicate votes are ignored. */
  vote(socket: WebSocket, index: unknown, optionId: unknown): void {
    const binding = this.socketPlayer.get(socket);
    if (binding === undefined) return;
    binding.room.game.submitVote(binding.player.playerId, index, optionId);
  }

  // Internals -------------------------------------------------------------

  private createRoom(): Room {
    let code = generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }
    const game = new Game({
      questions: this.questions,
      fibbageQuestions: this.fibbageQuestions,
      questionDurationMs: this.questionDurationMs,
      revealDurationMs: this.revealDurationMs,
      fibRevealDurationMs: this.fibRevealDurationMs,
      scoreboardDurationMs: this.scoreboardDurationMs,
      imageReadyTimeoutMs: this.imageReadyTimeoutMs,
      clock: this.clock,
      random: this.random,
      onEvent: (event) => {
        const room = this.rooms.get(code);
        if (room !== undefined) this.handleGameEvent(room, event);
      },
    });
    const room: Room = {
      code,
      players: [],
      hosts: new Set(),
      idleTimer: null,
      game,
      lobbyOptions: this.defaultLobbySelection(),
      lobbyDurationChosen: false,
    };
    this.rooms.set(code, room);
    return room;
  }

  /** S31: the defaults a room starts with and resets to on return to `lobby`. */
  private defaultLobbySelection(): LobbySelection {
    return {
      ...DEFAULT_LOBBY_OPTIONS,
      categories: this.categories.map((option) => option.slug),
    };
  }

  /** S31: `lobbyOptions` goes to the TV sockets and the co-host's phone only. */
  private sendLobbyOptions(room: Room): void {
    const message: LobbyOptionsMessage = {
      type: 'lobbyOptions',
      ...room.lobbyOptions,
      categories: [...room.lobbyOptions.categories],
    };
    for (const socket of room.hosts) sendJson(socket, message);
    for (const player of room.players) {
      if (!player.cohost) continue;
      for (const socket of player.sockets) sendJson(socket, message);
    }
  }

  private latestRoom(): Room | undefined {
    const codes = [...this.rooms.keys()];
    return codes.length > 0 ? this.rooms.get(codes[codes.length - 1]) : undefined;
  }

  private createPlayer(room: Room, nickname: string): Player | null {
    const number = this.takeNumber(room);
    if (number === null) return null;

    const identity = identityForNumber(number);
    const player: Player = {
      playerId: randomUUID(),
      token: randomBytes(16).toString('hex'),
      nickname,
      number,
      color: identity.color,
      shape: identity.shape,
      sockets: new Set(),
      expiry: null,
      disconnectedAt: null,
      cohost: false,
    };
    room.players.push(player);
    return player;
  }

  /**
   * The lowest free number in 1..MAX_PLAYERS. When every identity is held by a record,
   * the oldest disconnected one gives up its slot; a connected player is never evicted.
   * Returns null when all MAX_PLAYERS players are connected.
   */
  private takeNumber(room: Room): number | null {
    const used = new Set(room.players.map((player) => player.number));
    for (let number = 1; number <= MAX_PLAYERS; number += 1) {
      if (!used.has(number)) return number;
    }

    let ghost: Player | null = null;
    for (const player of room.players) {
      if (player.sockets.size > 0) continue;
      if (ghost === null || (player.disconnectedAt ?? 0) < (ghost.disconnectedAt ?? 0)) {
        ghost = player;
      }
    }
    if (ghost === null) return null;

    this.dropPlayer(room, ghost);
    return ghost.number;
  }

  /**
   * Unhooks the socket from any room or player it was bound to. With `keepPlayer` the
   * player record waits for a token reattach; without it the player leaves at once.
   */
  private detach(socket: WebSocket, keepPlayer: boolean): void {
    const binding = this.socketPlayer.get(socket);
    if (binding !== undefined) {
      this.socketPlayer.delete(socket);
      const { room, player } = binding;
      player.sockets.delete(socket);
      if (player.sockets.size === 0) {
        if (keepPlayer) {
          player.disconnectedAt = Date.now();
          player.expiry = setTimeout(() => this.removePlayer(room, player), PLAYER_GRACE_MS);
          player.expiry.unref?.();
        } else {
          this.dropPlayer(room, player);
        }
      }
    }

    const room = this.socketRoom.get(socket);
    if (room !== undefined) {
      room.hosts.delete(socket);
      this.socketRoom.delete(socket);
    }
  }

  private removePlayer(room: Room, player: Player): void {
    this.dropPlayer(room, player);
    this.syncGame(room);
    this.broadcast(room);
    this.scheduleIdleCleanupIfEmpty(room);
  }

  private dropPlayer(room: Room, player: Player): void {
    if (player.expiry !== null) {
      clearTimeout(player.expiry);
      player.expiry = null;
    }
    const index = room.players.indexOf(player);
    if (index >= 0) room.players.splice(index, 1);
  }

  /**
   * S18: `startGame` and `playAgain` come from a host socket of the room, or from the
   * socket of its co-host player. Every other host-only frame checks `room.hosts` itself.
   */
  private mayControlRoom(room: Room, socket: WebSocket): boolean {
    if (room.hosts.has(socket)) return true;
    const binding = this.socketPlayer.get(socket);
    if (binding === undefined || binding.room !== room) return false;
    return binding.player.cohost && binding.player.sockets.size > 0;
  }

  private syncGame(room: Room): void {
    room.game.syncPlayers(
      room.players.map((player) => ({
        playerId: player.playerId,
        connected: player.sockets.size > 0,
        number: player.number,
        nickname: player.nickname,
      })),
    );
  }

  private handleGameEvent(room: Room, event: GameEvent): void {
    switch (event.type) {
      case 'question': {
        for (const socket of room.hosts) sendJson(socket, event.message);
        const forPhone = phoneQuestion(event.message);
        for (const player of room.players) {
          // Spectators who joined mid-game never get a question of the running game.
          if (!room.game.isParticipant(player.playerId)) continue;
          for (const socket of player.sockets) sendJson(socket, forPhone);
        }
        break;
      }
      case 'progress':
        for (const socket of room.hosts) sendJson(socket, event.message);
        break;
      case 'questionReady':
        // S13: the TV and the phones both learn when the image question's timer starts.
        this.sendToParticipants(room, event.message);
        break;
      case 'reveal': {
        for (const socket of room.hosts) sendJson(socket, event.message);
        // Each phone learns only its own result: never the correct index or the counts.
        for (const player of room.players) {
          const phoneReveal: PhoneRevealMessage | null = room.game.phoneRevealFor(player.playerId);
          if (phoneReveal === null) continue;
          for (const socket of player.sockets) sendJson(socket, phoneReveal);
        }
        break;
      }
      case 'lie':
        this.sendFibbageFrames(room, event.message, phoneLie(event.message));
        break;
      case 'vote':
        this.sendFibbageFrames(room, event.message, phoneVote(event.message));
        break;
      case 'fibreveal': {
        for (const socket of room.hosts) sendJson(socket, event.message);
        // Each phone gets only its own result: no authors, no other players' points.
        for (const player of room.players) {
          const phoneReveal: PhoneFibRevealMessage | null = room.game.phoneFibRevealFor(
            player.playerId,
          );
          if (phoneReveal === null) continue;
          for (const socket of player.sockets) sendJson(socket, phoneReveal);
        }
        break;
      }
      case 'scoreboard':
        this.sendToAll(room, event.message);
        break;
      case 'phase':
        this.broadcast(room);
        break;
    }
  }

  /** Sends `questionReady` to the TV and to every participant phone, not to spectators. */
  private sendToParticipants(room: Room, message: QuestionReadyMessage): void {
    for (const socket of room.hosts) sendJson(socket, message);
    for (const player of room.players) {
      if (!room.game.isParticipant(player.playerId)) continue;
      for (const socket of player.sockets) sendJson(socket, message);
    }
  }

  /**
   * S20: fibbage `lie` and `vote` go to the TV with the TV-only image fields and to every
   * participant phone as the phone projection, which never carries the image.
   */
  private sendFibbageFrames(
    room: Room,
    tvMessage: LieMessage | VoteMessage,
    phoneMessage: LieMessage | VoteMessage,
  ): void {
    for (const socket of room.hosts) sendJson(socket, tvMessage);
    for (const player of room.players) {
      if (!room.game.isParticipant(player.playerId)) continue;
      for (const socket of player.sockets) sendJson(socket, phoneMessage);
    }
  }

  /** Sends a frame to the host sockets and to every phone socket in the room. */
  private sendToAll(room: Room, message: ScoreboardMessage): void {
    for (const socket of room.hosts) sendJson(socket, message);
    for (const player of room.players) {
      for (const socket of player.sockets) sendJson(socket, message);
    }
  }

  /** Brings a (re)connecting TV up to the current phase before the room roster lands. */
  private sendActiveState(room: Room, socket: WebSocket): void {
    // TV-only state: a socket that is not a host of this room never gets it.
    if (!room.hosts.has(socket)) return;
    const question = room.game.currentQuestion;
    if (question !== null) {
      sendJson(socket, question);
      const progress = room.game.currentProgress;
      if (progress !== null) sendJson(socket, progress);
      return;
    }
    const lie = room.game.currentLie;
    if (lie !== null) {
      sendJson(socket, lie);
      return;
    }
    const vote = room.game.currentVote;
    if (vote !== null) {
      sendJson(socket, vote);
      return;
    }
    const fibReveal: FibRevealMessage | null = room.game.currentFibReveal;
    if (fibReveal !== null) {
      sendJson(socket, fibReveal);
      return;
    }
    const reveal = room.game.currentReveal;
    if (reveal !== null) {
      sendJson(socket, reveal);
      return;
    }
    const scoreboard = room.game.currentScoreboard;
    if (scoreboard !== null) sendJson(socket, scoreboard);
  }

  private scheduleIdleCleanupIfEmpty(room: Room): void {
    const hasSockets = room.hosts.size > 0 || room.players.some((player) => player.sockets.size > 0);
    if (hasSockets || room.idleTimer !== null) return;
    room.idleTimer = setTimeout(() => this.deleteRoom(room), ROOM_IDLE_TIMEOUT_MS);
    room.idleTimer.unref?.();
  }

  private deleteRoom(room: Room): void {
    room.idleTimer = null;
    room.game.dispose();
    for (const player of room.players) {
      if (player.expiry !== null) clearTimeout(player.expiry);
    }
    room.players = [];
    room.hosts.clear();
    this.rooms.delete(room.code);
  }

  private clearIdleTimer(room: Room): void {
    if (room.idleTimer === null) return;
    clearTimeout(room.idleTimer);
    room.idleTimer = null;
  }

  private broadcast(room: Room): void {
    const players = playersView(room);
    const phase = room.game.phase;
    const tvMessage: TvRoomMessage = {
      type: 'room',
      phase,
      code: room.code,
      players,
      maxPlayers: MAX_PLAYERS,
      categories: this.categories,
    };
    for (const socket of room.hosts) {
      sendJson(socket, tvMessage);
    }

    const hostConnected = room.hosts.size > 0;
    for (const player of room.players) {
      // S18: only the co-host's phone learns it is co-host and gets the lobby options.
      const phoneMessage: PhoneRoomMessage = {
        type: 'room',
        phase,
        code: room.code,
        players,
        maxPlayers: MAX_PLAYERS,
        hostConnected,
        youAreCohost: player.cohost,
        ...(player.cohost
          ? { categories: this.categories, lobbyDefaults: DEFAULT_LOBBY_OPTIONS }
          : {}),
      };
      for (const socket of player.sockets) {
        sendJson(socket, phoneMessage);
      }
    }
    // S31: the TV and the co-host phone render the lobby controls from the room state.
    if (phase === 'lobby') this.sendLobbyOptions(room);
  }

  private sendError(socket: WebSocket, code: ErrorCode): void {
    sendJson(socket, { type: 'error', code });
  }
}

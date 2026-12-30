import { randomBytes, randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import {
  MAX_PLAYERS,
  type CategoryOption,
  type ErrorCode,
  type FibRevealMessage,
  type JoinedMessage,
  type LieMessage,
  type PhoneFibRevealMessage,
  type PhoneRevealMessage,
  type PhoneRoomMessage,
  type PlayerShape,
  type PlayerView,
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
}

interface Room {
  code: string;
  players: Player[];
  hosts: Set<WebSocket>;
  idleTimer: NodeJS.Timeout | null;
  game: Game;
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
 * Phones get the question without the prompt and never the image URL or its alt text
 * (S13): the picture lives on the TV only.
 */
type PhoneQuestionMessage = Omit<QuestionMessage, 'prompt' | 'imageUrl' | 'imageAlt'>;

function phoneQuestion(message: QuestionMessage): PhoneQuestionMessage {
  return {
    type: 'question',
    index: message.index,
    total: message.total,
    questionType: message.questionType,
    choices: message.choices,
    endsAt: message.endsAt,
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
  }

  /** Code of the most recently created live room, or null when there is none. */
  activeRoomCode(): string | null {
    const codes = [...this.rooms.keys()];
    return codes.length > 0 ? codes[codes.length - 1] : null;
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
      if (lie !== null && !room.game.hasSubmittedLie(player.playerId)) sendJson(socket, lie);
      const vote = room.game.currentVote;
      if (vote !== null && !room.game.hasVoted(player.playerId)) sendJson(socket, vote);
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
   * TV -> server: start the run in this host's room with the lobby's options (S07).
   * Ignored unless the frame comes from a host in `lobby`; a frame with an invalid
   * option is dropped, and an empty category result answers `no_questions`.
   */
  startGame(socket: WebSocket, fields: Record<string, unknown> = {}): void {
    const room = this.socketRoom.get(socket);
    if (room === undefined || !room.hosts.has(socket)) return;
    if (room.game.phase !== 'lobby') return;
    const options = parseStartGameOptions(fields);
    if (options === null) return;
    this.syncGame(room);
    if (!room.game.start(options)) {
      this.sendError(socket, 'no_questions');
    }
  }

  /** TV -> server in `finished`, host socket only: zeroes scores and returns to `lobby`. */
  playAgain(socket: WebSocket): void {
    const room = this.socketRoom.get(socket);
    if (room === undefined || !room.hosts.has(socket)) return;
    if (room.game.phase !== 'finished') return;
    this.syncGame(room);
    room.game.playAgain();
  }

  /**
   * TV -> server (S13, D033): the image of the open question is painted, so the round
   * timer may start. Only a host socket of the room counts and only for the open index;
   * every other frame is ignored silently, with no error back.
   */
  imageReady(socket: WebSocket, index: unknown): void {
    const room = this.socketRoom.get(socket);
    if (room === undefined || !room.hosts.has(socket)) return;
    room.game.imageReady(index);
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
      onEvent: (event) => {
        const room = this.rooms.get(code);
        if (room !== undefined) this.handleGameEvent(room, event);
      },
    });
    const room: Room = { code, players: [], hosts: new Set(), idleTimer: null, game };
    this.rooms.set(code, room);
    return room;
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
        this.sendToParticipants(room, event.message);
        break;
      case 'vote':
        this.sendToParticipants(room, event.message);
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

  /** Sends a frame to the TV and to every participant phone, not to spectators. */
  private sendToParticipants(
    room: Room,
    message: LieMessage | VoteMessage | QuestionReadyMessage,
  ): void {
    for (const socket of room.hosts) sendJson(socket, message);
    for (const player of room.players) {
      if (!room.game.isParticipant(player.playerId)) continue;
      for (const socket of player.sockets) sendJson(socket, message);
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

    const phoneMessage: PhoneRoomMessage = {
      type: 'room',
      phase,
      code: room.code,
      players,
      maxPlayers: MAX_PLAYERS,
      hostConnected: room.hosts.size > 0,
    };
    for (const player of room.players) {
      for (const socket of player.sockets) {
        sendJson(socket, phoneMessage);
      }
    }
  }

  private sendError(socket: WebSocket, code: ErrorCode): void {
    sendJson(socket, { type: 'error', code });
  }
}

import { randomBytes, randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import {
  MAX_PLAYERS,
  type ErrorCode,
  type JoinedMessage,
  type PhoneRoomMessage,
  type PlayerShape,
  type PlayerView,
  type TvRoomMessage,
} from '../shared/protocol.js';
import { identityForNumber } from './identity.js';
import { nicknameKey, normalizeNickname } from './nickname.js';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, generateRoomCode } from './roomCode.js';

// A room outlives its last socket for this long, so a TV or phone reload finds it again.
export const ROOM_IDLE_TIMEOUT_MS = 10 * 60 * 1000;
// A disconnected player keeps their record for as long as the room lives, so a token
// rejoin at any point while the room is alive returns the same player.
export const PLAYER_GRACE_MS = ROOM_IDLE_TIMEOUT_MS;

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

function playersView(room: Room): PlayerView[] {
  return room.players
    .filter((player) => player.sockets.size > 0)
    .sort((left, right) => left.number - right.number)
    .map((player) => ({
      playerId: player.playerId,
      number: player.number,
      nickname: player.nickname,
      color: player.color,
      shape: player.shape,
    }));
}

/**
 * Owns every live room, its players and their sockets. The server is authoritative:
 * the phones only ask to join and never decide identities, numbers or the player list.
 */
export class RoomRegistry {
  private readonly rooms = new Map<string, Room>();
  private readonly socketRoom = new Map<WebSocket, Room>();
  private readonly socketPlayer = new Map<WebSocket, PlayerBinding>();

  /** Code of the most recently created live room, or null when there is none. */
  activeRoomCode(): string | null {
    const codes = [...this.rooms.keys()];
    return codes.length > 0 ? codes[codes.length - 1] : null;
  }

  /** A TV socket asks for a room. One host socket owns at most one room. */
  host(socket: WebSocket): void {
    const existing = this.socketRoom.get(socket);
    if (existing) {
      this.broadcast(existing);
      return;
    }

    const room = this.latestRoom() ?? this.createRoom();
    this.clearIdleTimer(room);
    this.socketRoom.set(socket, room);
    room.hosts.add(socket);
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
    this.broadcast(room);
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
    this.broadcast(room);
    this.scheduleIdleCleanupIfEmpty(room);
  }

  handleClose(socket: WebSocket): void {
    const binding = this.socketPlayer.get(socket);
    const room = binding?.room ?? this.socketRoom.get(socket);
    if (room === undefined) return;
    this.detach(socket, true);
    this.broadcast(room);
    this.scheduleIdleCleanupIfEmpty(room);
  }

  // Internals -------------------------------------------------------------

  private createRoom(): Room {
    let code = generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }
    const room: Room = { code, players: [], hosts: new Set(), idleTimer: null };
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

  private scheduleIdleCleanupIfEmpty(room: Room): void {
    const hasSockets = room.hosts.size > 0 || room.players.some((player) => player.sockets.size > 0);
    if (hasSockets || room.idleTimer !== null) return;
    room.idleTimer = setTimeout(() => this.deleteRoom(room), ROOM_IDLE_TIMEOUT_MS);
    room.idleTimer.unref?.();
  }

  private deleteRoom(room: Room): void {
    room.idleTimer = null;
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
    const tvMessage: TvRoomMessage = {
      type: 'room',
      code: room.code,
      players,
      maxPlayers: MAX_PLAYERS,
    };
    for (const socket of room.hosts) {
      sendJson(socket, tvMessage);
    }

    const phoneMessage: PhoneRoomMessage = {
      type: 'room',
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

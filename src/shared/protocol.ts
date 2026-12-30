// WebSocket protocol shared by the server and both browser views (S03).
// One JSON object per text frame: { "type": "...", ...fields }.

export const MAX_PLAYERS = 15;
export const NICKNAME_MAX_LENGTH = 20;

// Five hues in the R5 palette; colour is always paired with a shape and a number badge.
export const PLAYER_HUES = ['#6C4CE0', '#35C6E8', '#2FBF71', '#E4572E', '#FFC145'] as const;

export type PlayerShape = 'circle' | 'square' | 'triangle';

export type ErrorCode =
  | 'bad_code'
  | 'bad_nickname'
  | 'name_taken'
  | 'room_full'
  | 'room_not_found'
  | 'bad_message';

/** One player as both screens render them. Tokens never leave the server. */
export interface PlayerView {
  playerId: string;
  number: number;
  nickname: string;
  color: string;
  shape: PlayerShape;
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

// TV -> server ------------------------------------------------------------

export interface HostRequest {
  type: 'host';
}

export type ClientMessage = JoinRequest | UpdateNicknameRequest | LeaveRequest | HostRequest;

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
  code: string;
  players: PlayerView[];
  maxPlayers: number;
  hostConnected: boolean;
}

// Server -> TV ------------------------------------------------------------

export interface TvRoomMessage {
  type: 'room';
  code: string;
  players: PlayerView[];
  maxPlayers: number;
}

export interface ErrorMessage {
  type: 'error';
  code: ErrorCode;
}

export type ServerMessage = JoinedMessage | PhoneRoomMessage | TvRoomMessage | ErrorMessage;

import { WebSocket } from 'ws';
import type { ErrorCode } from '../shared/protocol.js';
import type { RoomRegistry } from './rooms.js';

function sendError(socket: WebSocket, code: ErrorCode): void {
  if (socket.readyState !== WebSocket.OPEN) return;
  try {
    socket.send(JSON.stringify({ type: 'error', code }));
  } catch {
    // The socket is going away.
  }
}

export interface SocketHubHandlers {
  /**
   * S33/D051: a host socket asked for a hard restart; the registry has already cleared
   * every room. The server spawns the replacement and exits, or logs the error and keeps
   * running.
   */
  restartServer?: () => void;
}

/**
 * Routes one socket's frames to the room registry. Every frame is validated here:
 * bad JSON, a binary frame or an unknown type answers with an error on that socket
 * only, never a crash and never a broadcast.
 */
export function handleSocket(
  socket: WebSocket,
  registry: RoomRegistry,
  handlers: SocketHubHandlers = {},
): void {
  socket.on('message', (data, isBinary) => {
    if (isBinary) {
      sendError(socket, 'bad_message');
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(data.toString());
    } catch {
      sendError(socket, 'bad_message');
      return;
    }

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      sendError(socket, 'bad_message');
      return;
    }

    const message = parsed as Record<string, unknown>;
    switch (message.type) {
      case 'host':
        registry.host(socket);
        break;
      case 'join':
        registry.join(socket, {
          code: message.code,
          nickname: message.nickname,
          token: message.token,
        });
        break;
      case 'updateNickname':
        registry.updateNickname(socket, message.nickname);
        break;
      case 'leave':
        registry.leave(socket);
        break;
      case 'startGame':
        // S07: the lobby's duration and category choices travel with the start frame.
        registry.startGame(socket, message);
        break;
      case 'setLobbyOptions':
        // S31, D049: the TV or co-host phone sets the room's lobby selection.
        registry.setLobbyOptions(socket, message);
        break;
      case 'playAgain':
        registry.playAgain(socket);
        break;
      case 'stopGame':
        // S32, D050: the TV or co-host phone stops the running game back to the lobby.
        registry.stopGame(socket);
        break;
      case 'restartServer':
        // S33, D051: hard server restart from the TV's host socket only; frames from
        // phones, the co-host's phone and unbound sockets are ignored silently.
        if (handlers.restartServer === undefined || !registry.isHost(socket)) break;
        registry.clearRooms();
        handlers.restartServer();
        break;
      case 'setCohost':
        // S18, D040: the TV promotes one player to co-host, or clears it with null.
        registry.setCohost(socket, message.playerId);
        break;
      case 'answer':
        registry.answer(socket, message.index, message.choice);
        break;
      case 'imageReady':
        // S13, B041: the TV reports the image painted (or failed); only a host socket
        // counts and a non-boolean `failed` drops the frame.
        registry.imageReady(socket, message.index, message.failed);
        break;
      case 'lie':
        // S09: fibbage lie text; validated and scored in the room's game.
        registry.lie(socket, message.index, message.text);
        break;
      case 'vote':
        // S09: fibbage vote for an anonymised option index.
        registry.vote(socket, message.index, message.optionId);
        break;
      default:
        sendError(socket, 'bad_message');
    }
  });

  socket.on('close', () => registry.handleClose(socket));
  socket.on('error', () => {
    // `ws` emits `close` after `error`, which is where the cleanup happens.
  });
}

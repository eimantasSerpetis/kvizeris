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

/**
 * Routes one socket's frames to the room registry. Every frame is validated here:
 * bad JSON, a binary frame or an unknown type answers with an error on that socket
 * only, never a crash and never a broadcast.
 */
export function handleSocket(socket: WebSocket, registry: RoomRegistry): void {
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
      case 'playAgain':
        registry.playAgain(socket);
        break;
      case 'answer':
        registry.answer(socket, message.index, message.choice);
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

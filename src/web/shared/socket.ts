import type { ClientMessage, ServerMessage } from '../../shared/protocol.js';

export interface LobbySocket {
  send(message: ClientMessage): void;
  close(): void;
}

export interface LobbySocketCallbacks {
  onOpen(): void;
  onMessage(message: ServerMessage): void;
  onClose(): void;
}

/** Opens the lobby socket at /ws on the same host and port as the page. */
export function openLobbySocket(callbacks: LobbySocketCallbacks): LobbySocket {
  const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${scheme}//${window.location.host}/ws`);

  socket.addEventListener('open', () => callbacks.onOpen());
  socket.addEventListener('close', () => callbacks.onClose());
  socket.addEventListener('message', (event) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (typeof parsed !== 'object' || parsed === null) return;
    callbacks.onMessage(parsed as ServerMessage);
  });

  return {
    send(message: ClientMessage): void {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    },
    close(): void {
      socket.close();
    },
  };
}

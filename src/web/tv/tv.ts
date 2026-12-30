import encodeQR from 'qr';
import type { PlayerView, ServerMessage, TvRoomMessage } from '../../shared/protocol.js';
import { createAvatar, createNumberBadge } from '../shared/avatar.js';
import { openLobbySocket, type LobbySocket } from '../shared/socket.js';

interface InfoResponse {
  roomCode: string | null;
  lanUrl: string;
  questionCount: number;
}

const RECONNECT_DELAY_MS = 1500;

/** The TV lobby: room code, QR, join URL and the live player list. */
export function mountTvView(root: HTMLElement): void {
  root.classList.add('tv');

  const codeText = document.createElement('p');
  codeText.className = 'room-code';
  codeText.textContent = '----';

  const qrBox = document.createElement('div');
  qrBox.className = 'qr';

  const joinUrlText = document.createElement('p');
  joinUrlText.className = 'join-url';

  const countText = document.createElement('p');
  countText.className = 'player-count';

  const playerList = document.createElement('ul');
  playerList.className = 'player-list';

  const startButton = document.createElement('button');
  startButton.type = 'button';
  startButton.className = 'start-button';
  startButton.textContent = 'Pradėti žaidimą';
  startButton.disabled = true;
  startButton.title = 'Netrukus';

  const joinPanel = document.createElement('section');
  joinPanel.className = 'panel join-panel';
  const codeLabel = document.createElement('p');
  codeLabel.className = 'label';
  codeLabel.textContent = 'Kambario kodas';
  joinPanel.append(codeLabel, codeText, qrBox, joinUrlText);

  const playersPanel = document.createElement('section');
  playersPanel.className = 'panel players-panel';
  playersPanel.append(countText, playerList, startButton);

  const title = document.createElement('h1');
  title.className = 'tv-title';
  title.textContent = 'Kvizeris';

  root.append(title, joinPanel, playersPanel);

  let lanUrl: string | null = null;
  let room: TvRoomMessage | null = null;
  let socket: LobbySocket | null = null;
  let renderedJoinUrl: string | null = null;

  function renderPlayers(players: PlayerView[]): void {
    playerList.replaceChildren();
    for (const player of players) {
      const item = document.createElement('li');
      item.className = 'player-row';
      item.append(
        createNumberBadge(player.number),
        createAvatar(player.shape, player.color, 48),
        createPlayerName(player.nickname),
      );
      playerList.append(item);
    }
  }

  function render(): void {
    if (room === null) return;
    codeText.textContent = room.code;
    countText.textContent = `Žaidėjai: ${room.players.length}/${room.maxPlayers}`;
    renderPlayers(room.players);

    if (lanUrl === null) return;
    const joinUrl = `${lanUrl}j/${room.code}`;
    joinUrlText.textContent = joinUrl;
    if (joinUrl === renderedJoinUrl) return;
    renderedJoinUrl = joinUrl;
    qrBox.innerHTML = encodeQR(joinUrl, 'svg', { scale: 8, border: 2 });
  }

  function handleMessage(message: ServerMessage): void {
    if (message.type === 'room') {
      room = message;
      render();
      return;
    }
    if (message.type === 'error') {
      console.warn('Lobby error', message.code);
    }
  }

  function connect(): void {
    socket = openLobbySocket({
      onOpen: () => socket?.send({ type: 'host' }),
      onMessage: handleMessage,
      onClose: () => {
        socket = null;
        window.setTimeout(connect, RECONNECT_DELAY_MS);
      },
    });
  }

  void (async () => {
    try {
      const response = await fetch('/api/info', { cache: 'no-store' });
      if (response.ok) {
        const info = (await response.json()) as InfoResponse;
        lanUrl = info.lanUrl;
        render();
      }
    } catch {
      // The room still shows without a join URL when /api/info is unavailable.
    }
  })();

  connect();
}

function createPlayerName(nickname: string): HTMLSpanElement {
  const name = document.createElement('span');
  name.className = 'player-name';
  // Always text, never HTML: nicknames are user input.
  name.textContent = nickname;
  return name;
}

import type {
  ErrorCode,
  PlayerShape,
  ServerMessage,
} from '../../shared/protocol.js';
import { createAvatar, createNumberBadge } from '../shared/avatar.js';
import { openLobbySocket, type LobbySocket } from '../shared/socket.js';

// The token is stored per room code, so one phone can keep several rooms apart.
const TOKEN_KEY = 'kvizeris.token.';
const NICKNAME_KEY = 'kvizeris.nickname.';
const RECONNECT_DELAY_MS = 2000;

const ERROR_MESSAGES: Record<ErrorCode, string> = {
  bad_code: 'Blogas kambario kodas',
  bad_nickname: 'Slapyvardis turi būti nuo 1 iki 20 simbolių',
  name_taken: 'Toks slapyvardis jau užimtas',
  room_full: 'Kambarys pilnas',
  room_not_found: 'Kambarys nerastas',
  bad_message: 'Nepavyko išsiųsti duomenų',
};

function readRoomCode(): string {
  const match = /^\/j\/([^/]+)\/?$/.exec(window.location.pathname);
  if (!match) return '';
  try {
    return decodeURIComponent(match[1]).toUpperCase();
  } catch {
    return '';
  }
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private browsing may refuse storage; the join still works without a token.
  }
}

/** The phone lobby: nickname, join button, then "Laukiama žaidimo pradžios". */
export function mountPhoneView(root: HTMLElement): void {
  const code = readRoomCode();
  root.classList.add('phone');

  const codeText = document.createElement('p');
  codeText.className = 'phone-code';
  codeText.textContent = code;

  const form = document.createElement('form');
  form.className = 'join-form';

  const codeLabel = document.createElement('p');
  codeLabel.className = 'label';
  codeLabel.textContent = 'Kambario kodas';

  const nicknameLabel = document.createElement('label');
  nicknameLabel.className = 'label';
  nicknameLabel.textContent = 'Įvesti slapyvardį';
  nicknameLabel.htmlFor = 'nickname';

  const input = document.createElement('input');
  input.id = 'nickname';
  input.className = 'nickname-input';
  input.type = 'text';
  input.maxLength = 20;
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  input.placeholder = 'Jonas';

  const button = document.createElement('button');
  button.type = 'submit';
  button.className = 'join-button';
  button.textContent = 'Prisijungti';

  const errorText = document.createElement('p');
  errorText.className = 'error';
  errorText.setAttribute('role', 'alert');

  form.append(codeLabel, codeText, nicknameLabel, input, button, errorText);

  const waiting = document.createElement('section');
  waiting.className = 'waiting';
  waiting.hidden = true;

  const waitingCode = document.createElement('p');
  waitingCode.className = 'label';
  waitingCode.textContent = `Kambario kodas ${code}`;

  const identity = document.createElement('div');
  identity.className = 'player-identity';

  const waitingText = document.createElement('p');
  waitingText.className = 'waiting-text';
  waitingText.textContent = 'Laukiama žaidimo pradžios';

  waiting.append(waitingCode, identity, waitingText);

  root.append(form, waiting);

  let socket: LobbySocket | null = null;
  let socketOpen = false;
  let desiredNickname: string | null = null;
  // The server owns the identity and the nickname; the phone only renders what it sends.
  let me: { playerId: string; number: number; color: string; shape: PlayerShape } | null = null;
  let myNickname: string | null = null;

  function sendJoin(nickname: string): void {
    const token = readStorage(TOKEN_KEY + code);
    socket?.send({
      type: 'join',
      code,
      nickname,
      ...(token === null ? {} : { token }),
    });
  }

  function connect(): void {
    if (socket !== null) return;
    socket = openLobbySocket({
      onOpen: () => {
        socketOpen = true;
        if (desiredNickname !== null) sendJoin(desiredNickname);
      },
      onMessage: handleMessage,
      onClose: () => {
        socket = null;
        socketOpen = false;
        if (desiredNickname !== null) window.setTimeout(connect, RECONNECT_DELAY_MS);
      },
    });
  }

  function showForm(message: string | null): void {
    waiting.hidden = true;
    form.hidden = false;
    errorText.textContent = message ?? '';
  }

  /** Renders once both the `joined` reply and the room's normalised nickname are known. */
  function showWaiting(): void {
    if (me === null || myNickname === null) return;
    form.hidden = true;
    waiting.hidden = false;
    identity.replaceChildren(
      createNumberBadge(me.number),
      createAvatar(me.shape, me.color, 56),
      createName(myNickname),
    );
  }

  function handleMessage(message: ServerMessage): void {
    if (message.type === 'joined') {
      writeStorage(TOKEN_KEY + code, message.token);
      writeStorage(NICKNAME_KEY + code, desiredNickname ?? '');
      me = {
        playerId: message.playerId,
        number: message.number,
        color: message.color,
        shape: message.shape,
      };
      myNickname = null;
      showWaiting();
      return;
    }

    if (message.type === 'error') {
      // The server refused this join: stop retrying and let the player fix the input.
      desiredNickname = null;
      me = null;
      myNickname = null;
      showForm(ERROR_MESSAGES[message.code] ?? 'Įvyko klaida');
      return;
    }

    // A `room` frame keeps the phone in step with the same lobby the TV shows.
    if (me !== null) {
      const mine = message.players.find((player) => player.playerId === me?.playerId);
      if (mine !== undefined) {
        myNickname = mine.nickname;
        showWaiting();
      }
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    errorText.textContent = '';
    const nickname = input.value;
    desiredNickname = nickname;
    if (socketOpen) {
      sendJoin(nickname);
    } else {
      connect();
    }
  });

  const savedNickname = readStorage(NICKNAME_KEY + code);
  const savedToken = readStorage(TOKEN_KEY + code);

  if (code === '') {
    showForm(ERROR_MESSAGES.bad_code);
    button.disabled = true;
    return;
  }

  if (savedNickname !== null && savedNickname !== '' && savedToken !== null) {
    // Reconnecting after a reload: the token reattaches to the same player.
    input.value = savedNickname;
    desiredNickname = savedNickname;
    connect();
  } else if (savedNickname !== null) {
    input.value = savedNickname;
  }

  input.focus();
  showForm(null);
}

function createName(nickname: string): HTMLSpanElement {
  const name = document.createElement('span');
  name.className = 'player-name';
  name.textContent = nickname;
  return name;
}

import type {
  ErrorCode,
  GamePhase,
  PhoneRoomMessage,
  PlayerShape,
  QuestionMessage,
  ServerMessage,
  StandingEntry,
  TvRoomMessage,
} from '../../shared/protocol.js';
import { createAvatar, createNumberBadge } from '../shared/avatar.js';
import { choiceLetter } from '../shared/choice.js';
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
  no_questions: 'Nėra klausimų žaidimui',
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

/** The phone: join form, lobby waiting, answer buttons, scoreboard, finished. */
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

  // In-game screen: answer buttons only (no prompt), then a locked status line.
  const answerGrid = document.createElement('div');
  answerGrid.className = 'phone-answers';

  const statusText = document.createElement('p');
  statusText.className = 'phone-status';
  statusText.setAttribute('role', 'status');

  const gameScreen = document.createElement('section');
  gameScreen.className = 'phone-game';
  gameScreen.hidden = true;
  gameScreen.append(answerGrid, statusText);

  // Between questions: own place and score only, the TV shows the standings.
  const scoreboardPlace = document.createElement('p');
  scoreboardPlace.className = 'phone-place';
  scoreboardPlace.hidden = true;

  const scoreboardScore = createScoreLine();
  scoreboardScore.box.hidden = true;

  const scoreboardWait = document.createElement('p');
  scoreboardWait.className = 'phone-wait';
  scoreboardWait.textContent = 'Laukiama kito klausimo';

  const scoreboardScreen = document.createElement('section');
  scoreboardScreen.className = 'phone-scoreboard-screen';
  scoreboardScreen.hidden = true;
  scoreboardScreen.append(scoreboardPlace, scoreboardScore.box, scoreboardWait);

  // Finished: own place and score, then wait for the host to restart the room.
  const finishedText = document.createElement('p');
  finishedText.className = 'phone-finished';
  finishedText.textContent = 'Žaidimas baigtas';

  const finishedPlace = document.createElement('p');
  finishedPlace.className = 'phone-place';
  finishedPlace.hidden = true;

  const finishedScore = createScoreLine();
  finishedScore.box.hidden = true;

  const finishedWait = document.createElement('p');
  finishedWait.className = 'phone-wait';
  finishedWait.textContent = 'Laukiama šeimininko';

  const finishedScreen = document.createElement('section');
  finishedScreen.className = 'phone-finished-screen';
  finishedScreen.hidden = true;
  finishedScreen.append(finishedText, finishedPlace, finishedScore.box, finishedWait);

  root.append(form, waiting, gameScreen, scoreboardScreen, finishedScreen);

  let socket: LobbySocket | null = null;
  let socketOpen = false;
  let desiredNickname: string | null = null;
  // The server owns the identity and the nickname; the phone only renders what it sends.
  let me: { playerId: string; number: number; color: string; shape: PlayerShape } | null = null;
  let myNickname: string | null = null;
  let question: QuestionMessage | null = null;
  let answeredChoice: number | null = null;
  let questionClosed = false;
  let phase: GamePhase = 'lobby';
  let standings: StandingEntry[] | null = null;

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

  function hidePanels(): void {
    form.hidden = true;
    waiting.hidden = true;
    gameScreen.hidden = true;
    scoreboardScreen.hidden = true;
    finishedScreen.hidden = true;
  }

  function showForm(message: string | null): void {
    hidePanels();
    form.hidden = false;
    errorText.textContent = message ?? '';
  }

  /** Renders once both the `joined` reply and the room's normalised nickname are known. */
  function showWaiting(): void {
    if (me === null || myNickname === null) return;
    hidePanels();
    waiting.hidden = false;
    identity.replaceChildren(
      createNumberBadge(me.number),
      createAvatar(me.shape, me.color, 56),
      createName(myNickname),
    );
  }

  function showGame(): void {
    hidePanels();
    gameScreen.hidden = false;
  }

  /** Own rank is 1 + the count of strictly higher scores; null for a spectator. */
  function ownPlace(): { rank: number; score: number } | null {
    if (me === null || standings === null) return null;
    const entry = standings.find((row) => row.playerId === me!.playerId);
    if (entry === undefined) return null;
    const higher = standings.filter((row) => row.score > entry.score).length;
    return { rank: 1 + higher, score: entry.score };
  }

  function showScoreboard(): void {
    if (standings !== null && ownPlace() === null) {
      // A late joiner is a spectator for the running game: stay in the lobby view.
      showWaiting();
      return;
    }
    hidePanels();
    scoreboardScreen.hidden = false;
    const place = ownPlace();
    scoreboardPlace.hidden = place === null;
    scoreboardScore.box.hidden = place === null;
    if (place !== null) {
      scoreboardPlace.textContent = `Tu esi ${place.rank} vietoje`;
      scoreboardScore.value.textContent = String(place.score);
    }
  }

  function showFinished(): void {
    hidePanels();
    finishedScreen.hidden = false;
    const place = ownPlace();
    finishedPlace.hidden = place === null;
    finishedScore.box.hidden = place === null;
    if (place !== null) {
      finishedPlace.textContent = `Tu esi ${place.rank} vietoje`;
      finishedScore.value.textContent = String(place.score);
    }
  }

  function renderAnswerButtons(): void {
    if (question === null) return;
    answerGrid.replaceChildren(
      ...question.choices.map((choice, index) => {
        const answerButton = document.createElement('button');
        answerButton.type = 'button';
        answerButton.className = `answer-button tile-${index % 4}`;

        const letter = document.createElement('span');
        letter.className = 'tile-letter';
        letter.textContent = choiceLetter(index);

        const text = document.createElement('span');
        text.className = 'tile-text';
        // Choices come from the pack; always text nodes, never HTML.
        text.textContent = choice;

        answerButton.append(letter, text);
        if (answeredChoice === null) {
          answerButton.addEventListener('click', () => submitAnswer(index));
        } else {
          answerButton.disabled = true;
          if (index === answeredChoice) answerButton.classList.add('chosen');
          else answerButton.hidden = true;
        }
        return answerButton;
      }),
    );
  }

  function renderGame(): void {
    showGame();
    if (question === null || questionClosed) {
      // No answer text on the phone in reveal; a reloaded phone without the open
      // question only waits here.
      answerGrid.replaceChildren();
      answerGrid.hidden = true;
      statusText.textContent =
        answeredChoice !== null && questionClosed ? 'Atsakymas priimtas' : 'Laukiama kitų atsakymų';
      return;
    }
    answerGrid.hidden = false;
    renderAnswerButtons();
    statusText.textContent = answeredChoice !== null ? 'Atsakymas priimtas' : '';
  }

  function submitAnswer(choice: number): void {
    if (question === null || answeredChoice !== null || questionClosed) return;
    // The server rejects anything after `endsAt`; do not show it as accepted.
    if (Date.now() >= question.endsAt) return;
    answeredChoice = choice;
    socket?.send({ type: 'answer', index: question.index, choice });
    renderGame();
  }

  function handleRoom(message: PhoneRoomMessage | TvRoomMessage, roomPhase: GamePhase): void {
    if (me === null) return;
    phase = roomPhase;
    const mine = message.players.find((player) => player.playerId === me?.playerId);
    if (mine !== undefined) myNickname = mine.nickname;

    if (roomPhase === 'lobby') {
      question = null;
      answeredChoice = null;
      questionClosed = false;
      standings = null;
      showWaiting();
      return;
    }
    if (roomPhase === 'finished') {
      showFinished();
      return;
    }
    if (roomPhase === 'scoreboard') {
      showScoreboard();
      return;
    }
    // A spectator (or a phone that reloaded after answering) has no question to show.
    if (question === null) {
      showWaiting();
      return;
    }
    renderGame();
  }

  function handleMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'joined': {
        writeStorage(TOKEN_KEY + code, message.token);
        writeStorage(NICKNAME_KEY + code, desiredNickname ?? '');
        me = {
          playerId: message.playerId,
          number: message.number,
          color: message.color,
          shape: message.shape,
        };
        myNickname = null;
        question = null;
        answeredChoice = null;
        questionClosed = false;
        standings = null;
        phase = 'lobby';
        showWaiting();
        return;
      }
      case 'error': {
        // The server refused this join: stop retrying and let the player fix the input.
        desiredNickname = null;
        me = null;
        myNickname = null;
        showForm(ERROR_MESSAGES[message.code] ?? 'Įvyko klaida');
        return;
      }
      case 'room':
        handleRoom(message, message.phase);
        return;
      case 'question':
        phase = 'question';
        question = message;
        answeredChoice = null;
        questionClosed = false;
        renderGame();
        return;
      case 'reveal':
        if (question !== null && message.index === question.index) {
          questionClosed = true;
          phase = 'reveal';
          renderGame();
        }
        return;
      case 'scoreboard':
        standings = message.standings;
        if (phase === 'finished') showFinished();
        else if (phase === 'scoreboard') showScoreboard();
        return;
      default:
        return;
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

function createScoreLine(): { box: HTMLParagraphElement; value: HTMLSpanElement } {
  const box = document.createElement('p');
  box.className = 'phone-score';
  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = 'Taškai';
  const value = document.createElement('span');
  value.className = 'phone-score-value';
  value.textContent = '0';
  box.append(label, value);
  return { box, value };
}

function createName(nickname: string): HTMLSpanElement {
  const name = document.createElement('span');
  name.className = 'player-name';
  name.textContent = nickname;
  return name;
}

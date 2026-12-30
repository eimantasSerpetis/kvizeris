import encodeQR from 'qr';
import {
  QUESTION_DURATION_MS,
  type PlayerView,
  type QuestionMessage,
  type RevealMessage,
  type ServerMessage,
  type TvRoomMessage,
} from '../../shared/protocol.js';
import { createAvatar, createNumberBadge } from '../shared/avatar.js';
import { choiceLetter } from '../shared/choice.js';
import { openLobbySocket, type LobbySocket } from '../shared/socket.js';

interface InfoResponse {
  roomCode: string | null;
  lanUrl: string;
  questionCount: number;
}

type Screen = 'lobby' | 'question' | 'reveal' | 'finished';
type TileState = 'neutral' | 'correct' | 'wrong' | 'dimmed';

const RECONNECT_DELAY_MS = 1500;
const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** The TV: lobby, question with countdown and tiles, reveal, finished. */
export function mountTvView(root: HTMLElement): void {
  root.classList.add('tv');

  const title = document.createElement('h1');
  title.className = 'tv-title';
  title.textContent = 'Kvizeris';

  // Lobby screen ----------------------------------------------------------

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

  const lobbyError = document.createElement('p');
  lobbyError.className = 'error lobby-error';
  lobbyError.setAttribute('role', 'alert');
  lobbyError.hidden = true;

  const joinPanel = document.createElement('section');
  joinPanel.className = 'panel join-panel';
  const codeLabel = document.createElement('p');
  codeLabel.className = 'label';
  codeLabel.textContent = 'Kambario kodas';
  joinPanel.append(codeLabel, codeText, qrBox, joinUrlText);

  const playersPanel = document.createElement('section');
  playersPanel.className = 'panel players-panel';
  playersPanel.append(countText, playerList, startButton, lobbyError);

  const lobbyScreen = document.createElement('div');
  lobbyScreen.className = 'tv-lobby';
  lobbyScreen.append(joinPanel, playersPanel);

  // Question screen -------------------------------------------------------

  const questionCounter = document.createElement('p');
  questionCounter.className = 'question-counter';

  const timer = createTimer();
  const timerRow = document.createElement('div');
  timerRow.className = 'question-top';
  timerRow.append(questionCounter, timer.box);

  const promptText = document.createElement('h2');
  promptText.className = 'question-prompt';

  const tilesGrid = document.createElement('div');
  tilesGrid.className = 'answer-grid tv-answers';

  const answeredCount = document.createElement('p');
  answeredCount.className = 'answered-count';
  answeredCount.textContent = 'Atsakė 0 iš 0';

  const questionScreen = document.createElement('section');
  questionScreen.className = 'screen question-screen';
  questionScreen.append(timerRow, promptText, tilesGrid, answeredCount);

  // Reveal screen ---------------------------------------------------------

  const revealHeading = document.createElement('h2');
  revealHeading.className = 'reveal-heading';
  revealHeading.textContent = 'Teisingas atsakymas';

  const revealTiles = document.createElement('div');
  revealTiles.className = 'answer-grid tv-answers';

  const revealPoints = document.createElement('ul');
  revealPoints.className = 'reveal-points';

  const revealScreen = document.createElement('section');
  revealScreen.className = 'screen reveal-screen';
  revealScreen.append(revealHeading, revealTiles, revealPoints);

  // Finished screen -------------------------------------------------------

  const finishedHeading = document.createElement('h2');
  finishedHeading.className = 'finished-heading';
  finishedHeading.textContent = 'Žaidimas baigtas';

  const finishedScreen = document.createElement('section');
  finishedScreen.className = 'screen finished-screen';
  finishedScreen.append(finishedHeading);

  root.append(title, lobbyScreen, questionScreen, revealScreen, finishedScreen);

  // State -----------------------------------------------------------------

  let screen: Screen = 'lobby';
  let lanUrl: string | null = null;
  let room: TvRoomMessage | null = null;
  let question: QuestionMessage | null = null;
  let reveal: RevealMessage | null = null;
  let progress = { answered: 0, total: 0 };
  let socket: LobbySocket | null = null;
  let renderedJoinUrl: string | null = null;
  let countdownFrame = 0;

  function showScreen(next: Screen): void {
    screen = next;
    title.hidden = next !== 'lobby';
    lobbyScreen.hidden = next !== 'lobby';
    questionScreen.hidden = next !== 'question';
    revealScreen.hidden = next !== 'reveal';
    finishedScreen.hidden = next !== 'finished';
  }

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

  function updateProgressCount(): void {
    answeredCount.textContent = `Atsakė ${progress.answered} iš ${progress.total}`;
  }

  function applyRoom(message: TvRoomMessage): void {
    room = message;
    const connected = message.players.filter((player) => player.connected);
    codeText.textContent = message.code;
    countText.textContent = `Žaidėjai: ${connected.length}/${message.maxPlayers}`;
    renderPlayers(connected);
    startButton.disabled = connected.length === 0;

    if (lanUrl !== null) {
      const joinUrl = `${lanUrl}j/${message.code}`;
      joinUrlText.textContent = joinUrl;
      if (joinUrl !== renderedJoinUrl) {
        renderedJoinUrl = joinUrl;
        qrBox.innerHTML = encodeQR(joinUrl, 'svg', { scale: 8, border: 2 });
      }
    }

    if (message.phase === 'finished') {
      if (screen !== 'finished') {
        stopCountdown();
        showScreen('finished');
      }
      return;
    }
    // A roster change during the reveal updates the player names beside the points.
    if (screen === 'reveal') renderReveal();
  }

  function handleQuestion(message: QuestionMessage): void {
    question = message;
    reveal = null;
    progress = {
      answered: 0,
      total: room === null ? 0 : room.players.filter((player) => player.connected).length,
    };
    showScreen('question');
    questionCounter.textContent = `Klausimas ${message.index + 1} iš ${message.total}`;
    promptText.textContent = message.prompt;
    tilesGrid.replaceChildren(
      ...message.choices.map((choice, index) => createTile(choice, index, 'neutral')),
    );
    updateProgressCount();
    startCountdown(message.endsAt);
  }

  function handleProgress(message: { answered: number; total: number }): void {
    progress = { answered: message.answered, total: message.total };
    if (screen === 'question') updateProgressCount();
  }

  function handleReveal(message: RevealMessage): void {
    stopCountdown();
    reveal = message;
    showScreen('reveal');
    renderReveal();
  }

  function renderReveal(): void {
    const current = reveal;
    if (current === null) return;
    revealTiles.replaceChildren(
      ...current.choices.map((choice, index) => {
        const state: TileState =
          index === current.correctIndex
            ? 'correct'
            : (current.counts[index] ?? 0) > 0
              ? 'wrong'
              : 'dimmed';
        return createTile(choice, index, state);
      }),
    );
    renderRevealPoints();
  }

  function renderRevealPoints(): void {
    revealPoints.replaceChildren();
    if (reveal === null || room === null) return;
    const byId = new Map(room.players.map((player) => [player.playerId, player]));
    const rows = Object.entries(reveal.points)
      .map(([playerId, points]) => ({ points, player: byId.get(playerId) }))
      .filter(
        (row): row is { points: number; player: PlayerView } =>
          row.player !== undefined && row.points > 0,
      )
      .sort(
        (left, right) => right.points - left.points || left.player.number - right.player.number,
      );
    for (const row of rows) {
      const item = document.createElement('li');
      item.className = 'reveal-point';
      const score = document.createElement('span');
      score.className = 'reveal-point-score';
      score.textContent = `+${row.points}`;
      item.append(
        createNumberBadge(row.player.number),
        createAvatar(row.player.shape, row.player.color, 40),
        createPlayerName(row.player.nickname),
        score,
      );
      revealPoints.append(item);
    }
  }

  function startCountdown(endsAt: number): void {
    stopCountdown();
    const paint = (): void => {
      const remaining = Math.max(0, endsAt - Date.now());
      const fraction = Math.min(1, remaining / QUESTION_DURATION_MS);
      timer.progress.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - fraction));
      timer.value.textContent = String(Math.ceil(remaining / 1000));
      if (remaining > 0) {
        countdownFrame = window.requestAnimationFrame(paint);
      } else {
        countdownFrame = 0;
      }
    };
    paint();
  }

  function stopCountdown(): void {
    if (countdownFrame !== 0) window.cancelAnimationFrame(countdownFrame);
    countdownFrame = 0;
  }

  function handleMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'room':
        applyRoom(message);
        return;
      case 'question':
        handleQuestion(message);
        return;
      case 'progress':
        handleProgress(message);
        return;
      case 'reveal':
        // Only the TV's reveal carries the correct index.
        if ('correctIndex' in message) handleReveal(message);
        return;
      case 'error':
        if (message.code === 'no_questions') {
          lobbyError.textContent = 'Nėra klausimų žaidimui';
          lobbyError.hidden = false;
        } else {
          console.warn('TV error', message.code);
        }
        return;
      default:
        return;
    }
  }

  startButton.addEventListener('click', () => {
    lobbyError.hidden = true;
    socket?.send({ type: 'startGame' });
  });

  function connect(): void {
    socket = openLobbySocket({
      onOpen: () => socket?.send({ type: 'host' }),
      onMessage: handleMessage,
      onClose: () => {
        socket = null;
        stopCountdown();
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
        if (room !== null) applyRoom(room);
      }
    } catch {
      // The room still shows without a join URL when /api/info is unavailable.
    }
  })();

  showScreen('lobby');
  connect();
}

function createTile(choice: string, index: number, state: TileState): HTMLDivElement {
  const tile = document.createElement('div');
  tile.className = `answer-tile tile-${index % 4} state-${state}`;

  const letter = document.createElement('span');
  letter.className = 'tile-letter';
  letter.textContent = choiceLetter(index);

  const text = document.createElement('span');
  text.className = 'tile-text';
  // Choices are question data, but they are still rendered as text only.
  text.textContent = choice;

  tile.append(letter, text);
  if (state === 'correct') {
    const tick = document.createElement('span');
    tick.className = 'tile-tick';
    tick.textContent = '✓';
    tick.setAttribute('aria-label', 'Teisingas atsakymas');
    tile.append(tick);
  }
  return tile;
}

function createTimer(): {
  box: HTMLDivElement;
  progress: SVGCircleElement;
  value: HTMLSpanElement;
} {
  const box = document.createElement('div');
  box.className = 'timer';

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 120');
  svg.setAttribute('class', 'timer-ring');
  svg.setAttribute('aria-hidden', 'true');

  const track = document.createElementNS(SVG_NS, 'circle');
  track.setAttribute('cx', '60');
  track.setAttribute('cy', '60');
  track.setAttribute('r', String(RING_RADIUS));
  track.setAttribute('class', 'timer-track');

  const progress = document.createElementNS(SVG_NS, 'circle');
  progress.setAttribute('cx', '60');
  progress.setAttribute('cy', '60');
  progress.setAttribute('r', String(RING_RADIUS));
  progress.setAttribute('class', 'timer-progress');
  progress.style.strokeDasharray = String(RING_CIRCUMFERENCE);
  progress.style.strokeDashoffset = String(RING_CIRCUMFERENCE);

  svg.append(track, progress);

  const value = document.createElement('span');
  value.className = 'timer-value';
  value.textContent = '0';

  box.append(svg, value);
  return { box, progress, value };
}

function createPlayerName(nickname: string): HTMLSpanElement {
  const name = document.createElement('span');
  name.className = 'player-name';
  // Always text, never HTML: nicknames are user input.
  name.textContent = nickname;
  return name;
}

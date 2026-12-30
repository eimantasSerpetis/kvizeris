import type {
  ErrorCode,
  GamePhase,
  LieMessage,
  PhoneFibRevealMessage,
  PhoneRevealMessage,
  PhoneRoomMessage,
  PlayerShape,
  QuestionMessage,
  ServerMessage,
  StandingEntry,
  TvRoomMessage,
  VoteMessage,
} from '../../shared/protocol.js';
import { createAvatar, createNumberBadge } from '../shared/avatar.js';
import { choiceLetter } from '../shared/choice.js';
import { openLobbySocket, type LobbySocket } from '../shared/socket.js';
import { timerLevelFor } from '../shared/sound.js';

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
  lie_is_truth: 'Tai teisingas atsakymas, sugalvok kitą',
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

  // In-game screen (S07): time left at the top, the answer buttons in the middle and the
  // player's own identity at the bottom. The reveal replaces the buttons.
  const phoneTime = document.createElement('p');
  phoneTime.className = 'phone-time';
  phoneTime.hidden = true;

  const answerGrid = document.createElement('div');
  answerGrid.className = 'phone-answers';

  const statusText = document.createElement('p');
  statusText.className = 'phone-status';
  statusText.setAttribute('role', 'status');

  const revealHeading = document.createElement('p');
  revealHeading.className = 'phone-reveal-heading';

  const revealPoints = document.createElement('p');
  revealPoints.className = 'phone-reveal-points';

  const revealCorrect = document.createElement('p');
  revealCorrect.className = 'phone-reveal-correct';

  const revealBox = document.createElement('div');
  revealBox.className = 'phone-reveal';
  revealBox.hidden = true;
  revealBox.append(revealHeading, revealPoints, revealCorrect);

  // Fibbage (S09): prompt with the blank, lie form, anonymous vote buttons, own result.
  const fibPrompt = document.createElement('p');
  fibPrompt.className = 'fib-prompt phone-fib-prompt';
  fibPrompt.hidden = true;

  const fibHeading = document.createElement('p');
  fibHeading.className = 'fib-heading';
  fibHeading.hidden = true;

  const lieInput = document.createElement('input');
  lieInput.className = 'lie-input';
  lieInput.type = 'text';
  lieInput.maxLength = 80;
  lieInput.autocomplete = 'off';
  lieInput.autocapitalize = 'off';
  lieInput.spellcheck = false;

  const lieSubmit = document.createElement('button');
  lieSubmit.type = 'submit';
  lieSubmit.className = 'lie-button';
  lieSubmit.textContent = 'Pateikti';

  const lieError = document.createElement('p');
  lieError.className = 'error lie-error';
  lieError.setAttribute('role', 'alert');
  lieError.hidden = true;

  const lieForm = document.createElement('form');
  lieForm.className = 'lie-form';
  lieForm.hidden = true;
  lieForm.append(lieInput, lieSubmit, lieError);

  const gameIdentity = document.createElement('div');
  gameIdentity.className = 'player-identity';

  const gameScreen = document.createElement('section');
  gameScreen.className = 'phone-game';
  gameScreen.hidden = true;
  gameScreen.append(
    phoneTime,
    fibPrompt,
    fibHeading,
    lieForm,
    answerGrid,
    statusText,
    revealBox,
    gameIdentity,
  );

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
  /** The player's own result of the closed question (S07); null until the reveal. */
  let phoneReveal: PhoneRevealMessage | null = null;
  let timeTimer: number | null = null;
  /** Round length seen when this question first painted; 0 until then (S08). */
  let timeDurationMs = 0;
  let phase: GamePhase = 'lobby';
  let standings: StandingEntry[] | null = null;
  // Fibbage state (S09): the current frames and this player's own actions.
  let fibLie: LieMessage | null = null;
  let fibVote: VoteMessage | null = null;
  let fibReveal: PhoneFibRevealMessage | null = null;
  let lieSubmitted = false;
  /** Normalised lower-case own lie, to block voting for an option holding it. */
  let ownLieKey: string | null = null;
  let votedOption: number | null = null;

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
    stopTimeDisplay();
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

  /** Number badge, avatar and the normalised nickname the server sent back. */
  function renderIdentity(target: HTMLElement): void {
    if (me === null || myNickname === null) return;
    target.replaceChildren(
      createNumberBadge(me.number),
      createAvatar(me.shape, me.color, 56),
      createName(myNickname),
    );
  }

  /** Renders once both the `joined` reply and the room's normalised nickname are known. */
  function showWaiting(): void {
    if (me === null || myNickname === null) return;
    hidePanels();
    waiting.hidden = false;
    renderIdentity(identity);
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

  function renderAnswerButtons(waiting: boolean): void {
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
        if (answeredChoice !== null) {
          answerButton.disabled = true;
          if (index === answeredChoice) {
            answerButton.classList.add('chosen');
            // S10: the chosen button replays the press bounce and ripple from its centre.
            markPressed(answerButton, null);
          } else {
            answerButton.hidden = true;
          }
        } else if (waiting) {
          // S13: an image question enables its buttons only on `questionReady`.
          answerButton.disabled = true;
          answerButton.classList.add('is-waiting');
        } else {
          answerButton.addEventListener('pointerdown', (event) => markPressed(answerButton, event));
          answerButton.addEventListener('click', () => submitAnswer(index));
        }
        return answerButton;
      }),
    );
  }

  function hideFibElements(): void {
    fibPrompt.hidden = true;
    fibHeading.hidden = true;
    lieForm.hidden = true;
  }

  function renderGame(): void {
    showGame();
    renderIdentity(gameIdentity);
    hideFibElements();
    if (question === null || questionClosed) {
      // No answer text on the phone once the question closed; the reveal shows the
      // player's own result, and a reloaded phone without the open question only waits.
      answerGrid.replaceChildren();
      answerGrid.hidden = true;
      phoneTime.hidden = true;
      stopTimeDisplay();
      if (renderPhoneReveal()) {
        statusText.textContent = '';
        return;
      }
      revealBox.hidden = true;
      statusText.textContent =
        answeredChoice !== null && questionClosed ? 'Atsakymas priimtas' : 'Laukiama kitų atsakymų';
      return;
    }
    phoneTime.hidden = false;
    revealBox.hidden = true;
    answerGrid.hidden = false;
    // S13: an image question's `endsAt` stays null until the server's `questionReady`.
    const endsAt = question.endsAt;
    renderAnswerButtons(endsAt === null);
    if (endsAt === null) {
      phoneTime.hidden = true;
      stopTimeDisplay();
      statusText.textContent = 'Laukiama nuotraukos';
      return;
    }
    statusText.textContent = answeredChoice !== null ? 'Atsakymas priimtas' : '';
    startTimeDisplay(endsAt);
  }

  /** Renders the fibbage step the phone is in; a reload without a frame only waits. */
  function renderFibFrame(): void {
    if (phase === 'lie' && fibLie !== null) {
      renderLie(fibLie);
      return;
    }
    if (phase === 'vote' && fibVote !== null) {
      renderVote(fibVote);
      return;
    }
    if (phase === 'fibreveal' && fibReveal !== null) {
      renderFibReveal(fibReveal);
      return;
    }
    showWaiting();
  }

  function renderLie(lie: LieMessage): void {
    showGame();
    renderIdentity(gameIdentity);
    fibPrompt.hidden = false;
    fibPrompt.textContent = lie.prompt;
    fibHeading.hidden = false;
    fibHeading.textContent = 'Sugalvok įtikinamą melą';
    lieForm.hidden = false;
    lieInput.disabled = lieSubmitted;
    lieSubmit.disabled = lieSubmitted;
    answerGrid.hidden = true;
    answerGrid.replaceChildren();
    revealBox.hidden = true;
    phoneTime.hidden = false;
    statusText.textContent = lieSubmitted ? 'Atsakymas priimtas' : '';
    startTimeDisplay(lie.endsAt);
  }

  function renderVote(vote: VoteMessage): void {
    showGame();
    renderIdentity(gameIdentity);
    fibPrompt.hidden = false;
    fibPrompt.textContent = vote.prompt;
    fibHeading.hidden = false;
    fibHeading.textContent = 'Balsuok už teisingą atsakymą';
    lieForm.hidden = true;
    revealBox.hidden = true;
    phoneTime.hidden = false;
    answerGrid.hidden = false;
    renderVoteButtons(vote);
    statusText.textContent = votedOption !== null ? 'Atsakymas priimtas' : '';
    startTimeDisplay(vote.endsAt);
  }

  function renderVoteButtons(vote: VoteMessage): void {
    answerGrid.replaceChildren(
      ...vote.options.map((option, index) => {
        const voteButton = document.createElement('button');
        voteButton.type = 'button';
        voteButton.className = `answer-button tile-${index % 4}`;

        const letter = document.createElement('span');
        letter.className = 'tile-letter';
        letter.textContent = choiceLetter(index);

        const text = document.createElement('span');
        text.className = 'tile-text';
        // Options are player input or pack data; always text nodes, never HTML.
        text.textContent = option;
        voteButton.append(letter, text);

        const ownLie =
          ownLieKey !== null &&
          option.trim().replace(/\s+/g, ' ').toLowerCase() === ownLieKey;
        if (votedOption !== null) {
          voteButton.disabled = true;
          if (index === votedOption) {
            voteButton.classList.add('chosen');
            markPressed(voteButton, null);
          } else {
            voteButton.hidden = true;
          }
        } else if (ownLie) {
          // The server ignores a vote for the option holding the player's own lie.
          voteButton.disabled = true;
          voteButton.classList.add('is-own-lie');
        } else {
          voteButton.addEventListener('pointerdown', (event) => markPressed(voteButton, event));
          voteButton.addEventListener('click', () => submitVote(index));
        }
        return voteButton;
      }),
    );
  }

  function renderFibReveal(current: PhoneFibRevealMessage): void {
    showGame();
    renderIdentity(gameIdentity);
    hideFibElements();
    answerGrid.hidden = true;
    answerGrid.replaceChildren();
    phoneTime.hidden = true;
    stopTimeDisplay();
    revealBox.hidden = false;
    if (current.correct) {
      revealHeading.className = 'phone-reveal-heading is-correct';
      revealHeading.textContent = 'Teisingai!';
      revealPoints.textContent = `+${current.points}`;
      revealPoints.hidden = false;
    } else if (current.points > 0) {
      revealHeading.className = 'phone-reveal-heading is-correct';
      revealHeading.textContent = `Surinkai ${current.points} taškų`;
      revealPoints.textContent = '';
      revealPoints.hidden = true;
    } else {
      revealHeading.className = 'phone-reveal-heading is-wrong';
      revealHeading.textContent = 'Oi, nepataikei!';
      revealPoints.textContent = '';
      revealPoints.hidden = true;
    }
    // The truth text comes from the pack through the server, never from a player.
    revealCorrect.textContent = current.truthText;
    statusText.textContent = '';
  }

  function submitVote(optionId: number): void {
    if (fibVote === null || votedOption !== null || phase !== 'vote') return;
    if (Date.now() >= fibVote.endsAt) return;
    votedOption = optionId;
    socket?.send({ type: 'vote', index: fibVote.index, optionId });
    renderVote(fibVote);
  }

  /** Shows this player's own result of the closed question; false when there is none. */
  function renderPhoneReveal(): boolean {
    const current = phoneReveal;
    if (current === null) return false;
    revealBox.hidden = false;
    revealHeading.className = current.correct
      ? 'phone-reveal-heading is-correct'
      : 'phone-reveal-heading is-wrong';
    // S10 copy: 'Teisingai! +N' on a hit, 'Oi, nepataikei!' on a miss.
    revealHeading.textContent = current.correct ? 'Teisingai!' : 'Oi, nepataikei!';
    revealPoints.textContent = current.correct ? `+${current.points}` : '';
    revealPoints.hidden = !current.correct;
    // The correct choice text comes from the pack through the server, never from a player.
    revealCorrect.textContent = current.correctText;
    return true;
  }

  /** Seconds left, read from the frame's `endsAt`: the phone never asks the server. */
  function startTimeDisplay(endsAt: number): void {
    stopTimeDisplay();
    let shown = '';
    let shownLevel = '';
    const paint = (): void => {
      // Four times a second, so a value the server sent is never stale by a full second.
      const remaining = Math.max(0, endsAt - Date.now());
      // The phone is not told the round length; the time left at the question's first
      // paint stands in for it, so the half-time colour follows the host's duration.
      if (timeDurationMs === 0) timeDurationMs = Math.max(remaining, 1);
      const text = `${Math.ceil(remaining / 1000)} s`;
      if (text !== shown) {
        shown = text;
        phoneTime.textContent = text;
      }
      // Same thresholds as the TV ring; phones make no sound.
      const level = timerLevelFor(remaining, timeDurationMs);
      if (level !== shownLevel) {
        shownLevel = level;
        phoneTime.dataset.level = level;
      }
    };
    paint();
    timeTimer = window.setInterval(paint, 250);
  }

  function stopTimeDisplay(): void {
    if (timeTimer !== null) window.clearInterval(timeTimer);
    timeTimer = null;
  }

  function submitAnswer(choice: number): void {
    if (question === null || answeredChoice !== null || questionClosed) return;
    // S13: no answer before the image question's timer started.
    const endsAt = question.endsAt;
    if (endsAt === null) return;
    // The server rejects anything after `endsAt`; do not show it as accepted.
    if (Date.now() >= endsAt) return;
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
      timeDurationMs = 0;
      answeredChoice = null;
      questionClosed = false;
      phoneReveal = null;
      standings = null;
      fibLie = null;
      fibVote = null;
      fibReveal = null;
      lieSubmitted = false;
      ownLieKey = null;
      votedOption = null;
      lieInput.value = '';
      lieError.hidden = true;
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
    if (roomPhase === 'lie' || roomPhase === 'vote' || roomPhase === 'fibreveal') {
      // A spectator (or a phone that reloaded after acting) has no fibbage frame.
      if (fibLie === null && fibVote === null && fibReveal === null) {
        showWaiting();
        return;
      }
      renderFibFrame();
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
        timeDurationMs = 0;
        answeredChoice = null;
        questionClosed = false;
        phoneReveal = null;
        standings = null;
        fibLie = null;
        fibVote = null;
        fibReveal = null;
        lieSubmitted = false;
        ownLieKey = null;
        votedOption = null;
        phase = 'lobby';
        showWaiting();
        return;
      }
      case 'error': {
        if (message.code === 'lie_is_truth') {
          // The lie equalled an accepted truth: let the player type another one.
          lieSubmitted = false;
          ownLieKey = null;
          lieError.textContent = ERROR_MESSAGES.lie_is_truth;
          lieError.hidden = false;
          if (fibLie !== null && phase === 'lie') renderLie(fibLie);
          return;
        }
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
        timeDurationMs = 0;
        answeredChoice = null;
        questionClosed = false;
        phoneReveal = null;
        renderGame();
        return;
      case 'questionReady':
        // S13: an image question's timer starts here; the buttons unlock on this frame.
        if (question === null || message.index !== question.index) return;
        question = { ...question, endsAt: message.endsAt };
        timeDurationMs = 0;
        if (phase === 'question') renderGame();
        return;
      case 'reveal':
        // The phone's reveal carries only this player's own result, never the TV frame.
        if (question !== null && message.index === question.index && 'correct' in message) {
          questionClosed = true;
          phoneReveal = message;
          phase = 'reveal';
          renderGame();
        }
        return;
      case 'lie':
        phase = 'lie';
        fibLie = message;
        fibVote = null;
        fibReveal = null;
        lieSubmitted = false;
        ownLieKey = null;
        votedOption = null;
        timeDurationMs = 0;
        lieInput.value = '';
        lieError.hidden = true;
        renderFibFrame();
        return;
      case 'vote':
        phase = 'vote';
        fibVote = message;
        fibLie = null;
        fibReveal = null;
        votedOption = null;
        timeDurationMs = 0;
        renderFibFrame();
        return;
      case 'fibreveal':
        // The phone frame carries only this player's own result, never the TV frame.
        if ('truthText' in message) {
          phase = 'fibreveal';
          fibReveal = message;
          fibLie = null;
          fibVote = null;
          renderFibFrame();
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

  lieForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (fibLie === null || phase !== 'lie' || lieSubmitted) return;
    if (Date.now() >= fibLie.endsAt) return;
    const normalized = lieInput.value.trim().replace(/\s+/g, ' ');
    if (normalized === '' || [...normalized].length > 80) return;
    lieSubmitted = true;
    ownLieKey = normalized.toLowerCase();
    lieError.hidden = true;
    socket?.send({ type: 'lie', index: fibLie.index, text: normalized });
    renderLie(fibLie);
  });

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

/**
 * Marks a pressed answer button (S10): the bounce and ripple live in the stylesheet
 * inside the reduced-motion guard. A null event starts the ripple from the centre.
 */
function markPressed(button: HTMLButtonElement, event: PointerEvent | null): void {
  if (event !== null) {
    const rect = button.getBoundingClientRect();
    button.style.setProperty('--ripple-x', `${event.clientX - rect.left}px`);
    button.style.setProperty('--ripple-y', `${event.clientY - rect.top}px`);
  }
  button.classList.remove('is-pressed');
  // Reading the layout restarts the animation on a button that was pressed before.
  void button.offsetWidth;
  button.classList.add('is-pressed');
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

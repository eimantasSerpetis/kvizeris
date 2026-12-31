import {
  DEFAULT_LOBBY_OPTIONS,
  QUESTION_COUNTS,
  QUESTION_DURATIONS_MS,
  type CategoryOption,
  type DifficultyChoice,
  type ErrorCode,
  type GamePhase,
  type LieMessage,
  type LobbyOptionsMessage,
  type LobbySelection,
  type PhoneFibRevealMessage,
  type PhoneQuestionMessage,
  type PhoneRevealMessage,
  type PhoneRoomMessage,
  type PlayerShape,
  type ServerMessage,
  type StandingEntry,
  type VoteMessage,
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

  form.dataset.screen = 'join';
  form.append(codeLabel, codeText, nicknameLabel, input, button, errorText);

  const waiting = document.createElement('section');
  waiting.className = 'waiting';
  waiting.dataset.screen = 'waiting';
  waiting.hidden = true;

  const waitingCode = document.createElement('p');
  waitingCode.className = 'label';
  waitingCode.textContent = `Kambario kodas ${code}`;

  const identity = document.createElement('div');
  identity.className = 'player-identity';

  const waitingText = document.createElement('p');
  waitingText.className = 'waiting-text';
  waitingText.textContent = 'Laukiama žaidimo pradžios';

  // Co-host lobby controls (S18, D040, S31): the same selection the TV shows. Both views
  // send `setLobbyOptions` on every change and render from the server's `lobbyOptions`.
  const cohostNote = document.createElement('p');
  cohostNote.className = 'cohost-note';
  cohostNote.textContent = 'Tu esi vedantysis';

  const cohostModeLabel = document.createElement('p');
  cohostModeLabel.className = 'label';
  cohostModeLabel.textContent = 'Žaidimo režimas';

  const cohostModeRow = document.createElement('div');
  cohostModeRow.className = 'mode-row';

  /** The last room selection shown; null until the `lobbyOptions` frame lands. */
  let lobbySelection: LobbySelection | null = null;

  const cohostModeButtons = (['classic', 'fibbage'] as const).map((mode) => {
    const modeButton = document.createElement('button');
    modeButton.type = 'button';
    modeButton.className = 'mode-button';
    modeButton.textContent = mode === 'classic' ? 'Klasika' : 'Fibbage';
    modeButton.addEventListener('click', () =>
      sendLobbySelection({ ...currentCohostSelection(), mode }),
    );
    cohostModeRow.append(modeButton);
    return { mode, button: modeButton };
  });

  const cohostModeGroup = document.createElement('div');
  cohostModeGroup.className = 'setting-group';
  cohostModeGroup.append(cohostModeLabel, cohostModeRow);

  const cohostDurationLabel = document.createElement('p');
  cohostDurationLabel.className = 'label';
  cohostDurationLabel.textContent = 'Trukmė';

  const cohostDurationRow = document.createElement('div');
  cohostDurationRow.className = 'duration-row';

  const cohostDurationButtons = QUESTION_DURATIONS_MS.map((durationMs) => {
    const durationButton = document.createElement('button');
    durationButton.type = 'button';
    durationButton.className = 'duration-button';
    durationButton.textContent = `${durationMs / 1000} s`;
    durationButton.addEventListener('click', () =>
      sendLobbySelection({ ...currentCohostSelection(), durationMs }),
    );
    cohostDurationRow.append(durationButton);
    return { durationMs, button: durationButton };
  });

  const cohostDurationGroup = document.createElement('div');
  cohostDurationGroup.className = 'setting-group';
  cohostDurationGroup.append(cohostDurationLabel, cohostDurationRow);

  const cohostDifficultyLabel = document.createElement('p');
  cohostDifficultyLabel.className = 'label';
  cohostDifficultyLabel.textContent = 'Sudėtingumas';

  const cohostDifficultyRow = document.createElement('div');
  cohostDifficultyRow.className = 'difficulty-row';

  const cohostDifficultyOptions: ReadonlyArray<{ value: DifficultyChoice; label: string }> = [
    { value: 'mixed', label: 'Visa' },
    { value: 'easy', label: 'Lengva' },
    { value: 'medium', label: 'Vidutinė' },
    { value: 'hard', label: 'Sunki' },
  ];

  const cohostDifficultyButtons = cohostDifficultyOptions.map((option) => {
    const difficultyButton = document.createElement('button');
    difficultyButton.type = 'button';
    difficultyButton.className = 'difficulty-button';
    difficultyButton.textContent = option.label;
    difficultyButton.addEventListener('click', () =>
      sendLobbySelection({ ...currentCohostSelection(), difficulty: option.value }),
    );
    cohostDifficultyRow.append(difficultyButton);
    return { value: option.value, button: difficultyButton };
  });

  const cohostDifficultyGroup = document.createElement('div');
  cohostDifficultyGroup.className = 'setting-group';
  cohostDifficultyGroup.append(cohostDifficultyLabel, cohostDifficultyRow);

  const cohostCountLabel = document.createElement('p');
  cohostCountLabel.className = 'label';
  cohostCountLabel.textContent = 'Klausimų skaičius';

  const cohostCountRow = document.createElement('div');
  cohostCountRow.className = 'count-row';

  const cohostCountButtons = QUESTION_COUNTS.map((questionCount) => {
    const countButton = document.createElement('button');
    countButton.type = 'button';
    countButton.className = 'count-button';
    countButton.textContent = String(questionCount);
    countButton.addEventListener('click', () =>
      sendLobbySelection({ ...currentCohostSelection(), questionCount }),
    );
    cohostCountRow.append(countButton);
    return { questionCount, button: countButton };
  });

  const cohostCountGroup = document.createElement('div');
  cohostCountGroup.className = 'setting-group';
  cohostCountGroup.append(cohostCountLabel, cohostCountRow);

  const cohostCategoriesLabel = document.createElement('p');
  cohostCategoriesLabel.className = 'label';
  cohostCategoriesLabel.textContent = 'Kategorijos';

  const cohostCategoryList = document.createElement('div');
  cohostCategoryList.className = 'category-list';

  const cohostCategoriesGroup = document.createElement('div');
  cohostCategoriesGroup.className = 'setting-group';
  cohostCategoriesGroup.append(cohostCategoriesLabel, cohostCategoryList);

  let cohostCategoryBoxes: Array<{ slug: string; box: HTMLInputElement }> = [];
  let renderedCohostCategoryKey = '';

  /** One checkbox per pack category; the ticks come from the room selection (S31). */
  function renderCohostCategories(categories: CategoryOption[]): void {
    const key = categories.map((option) => option.slug).join('|');
    if (key === renderedCohostCategoryKey) return;
    renderedCohostCategoryKey = key;
    cohostCategoryBoxes = [];
    cohostCategoryList.replaceChildren();
    for (const option of categories) {
      const label = document.createElement('label');
      label.className = 'category-option';

      const box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'category-checkbox';
      box.value = option.slug;
      // Before the first `lobbyOptions` frame every pack category is ticked.
      box.checked =
        lobbySelection === null || lobbySelection.categories.includes(option.slug);
      box.addEventListener('change', () => {
        const base = currentCohostSelection();
        const categories = box.checked
          ? [...base.categories.filter((slug) => slug !== option.slug), option.slug]
          : base.categories.filter((slug) => slug !== option.slug);
        sendLobbySelection({ ...base, categories });
      });

      const name = document.createElement('span');
      name.className = 'category-name';
      // Category labels come from the pack; always text nodes, never HTML.
      name.textContent = option.label;

      label.append(box, name);
      cohostCategoryList.append(label);
      cohostCategoryBoxes.push({ slug: option.slug, box });
    }
    cohostCategoriesGroup.hidden = categories.length === 0;
  }

  function selectedCohostCategories(): string[] {
    return [...currentCohostSelection().categories];
  }

  /** The selection to build the next `setLobbyOptions` frame from. */
  function currentCohostSelection(): LobbySelection {
    if (lobbySelection !== null) return lobbySelection;
    return {
      ...DEFAULT_LOBBY_OPTIONS,
      categories: cohostCategoryBoxes.map((entry) => entry.slug),
    };
  }

  /** Optimistic paint; the server's `lobbyOptions` frame reconciles it (S31). */
  function sendLobbySelection(next: LobbySelection): void {
    lobbySelection = next;
    renderCohostSelection(next);
    socket?.send({ type: 'setLobbyOptions', ...next, categories: [...next.categories] });
  }

  /** Paints every co-host control from one room selection (S31, D049). */
  function renderCohostSelection(selection: LobbySelection): void {
    for (const entry of cohostModeButtons) {
      const selected = entry.mode === selection.mode;
      entry.button.classList.toggle('selected', selected);
      entry.button.setAttribute('aria-pressed', String(selected));
    }
    for (const entry of cohostDurationButtons) {
      const selected = entry.durationMs === selection.durationMs;
      entry.button.classList.toggle('selected', selected);
      entry.button.setAttribute('aria-pressed', String(selected));
    }
    for (const entry of cohostDifficultyButtons) {
      const selected = entry.value === selection.difficulty;
      entry.button.classList.toggle('selected', selected);
      entry.button.setAttribute('aria-pressed', String(selected));
    }
    for (const entry of cohostCountButtons) {
      const selected = entry.questionCount === selection.questionCount;
      entry.button.classList.toggle('selected', selected);
      entry.button.setAttribute('aria-pressed', String(selected));
    }
    for (const entry of cohostCategoryBoxes) {
      entry.box.checked = selection.categories.includes(entry.slug);
    }
  }

  function applyLobbySelection(message: LobbyOptionsMessage): void {
    const selection: LobbySelection = {
      mode: message.mode,
      durationMs: message.durationMs,
      difficulty: message.difficulty,
      questionCount: message.questionCount,
      categories: [...message.categories],
    };
    lobbySelection = selection;
    renderCohostSelection(selection);
  }

  const cohostStartButton = document.createElement('button');
  cohostStartButton.type = 'button';
  cohostStartButton.className = 'start-button cohost-start-button';
  cohostStartButton.textContent = 'Pradėti žaidimą';
  cohostStartButton.disabled = true;

  const cohostError = document.createElement('p');
  cohostError.className = 'error cohost-error';
  cohostError.setAttribute('role', 'alert');
  cohostError.hidden = true;

  const cohostSettings = document.createElement('div');
  cohostSettings.className = 'lobby-settings phone-cohost-settings';
  cohostSettings.append(
    cohostModeGroup,
    cohostDurationGroup,
    cohostDifficultyGroup,
    cohostCountGroup,
    cohostCategoriesGroup,
  );

  const cohostPanel = document.createElement('div');
  cohostPanel.className = 'phone-cohost';
  cohostPanel.hidden = true;
  cohostPanel.append(cohostNote, cohostSettings, cohostStartButton, cohostError);

  waiting.append(waitingCode, identity, waitingText, cohostPanel);

  // In-game screen (S07): time left at the top, the answer buttons in the middle and the
  // player's own identity at the bottom. The reveal replaces the buttons.
  const phoneTime = document.createElement('p');
  phoneTime.className = 'phone-time';
  phoneTime.dataset.timer = '';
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

  // S19: the prompt and the image hint sit above the answer buttons; the image itself
  // stays on the TV (D041, D033).
  const questionPrompt = document.createElement('p');
  questionPrompt.className = 'phone-prompt';
  questionPrompt.hidden = true;

  const questionImageHint = document.createElement('p');
  questionImageHint.className = 'phone-image-hint';
  questionImageHint.textContent = 'Žiūrėk į ekraną';
  questionImageHint.hidden = true;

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

  // S32/D050: only the co-host may stop the running game, and only after confirming.
  const cohostStopButton = document.createElement('button');
  cohostStopButton.type = 'button';
  cohostStopButton.className = 'stop-button phone-stop-button';
  cohostStopButton.textContent = 'Sustabdyti';
  cohostStopButton.hidden = true;

  const stopConfirmText = document.createElement('p');
  stopConfirmText.className = 'stop-confirm-text';
  stopConfirmText.textContent = 'Tikrai sustabdyti žaidimą?';

  const stopConfirmYes = document.createElement('button');
  stopConfirmYes.type = 'button';
  stopConfirmYes.className = 'stop-confirm-yes';
  stopConfirmYes.textContent = 'Taip, sustabdyti';

  const stopConfirmNo = document.createElement('button');
  stopConfirmNo.type = 'button';
  stopConfirmNo.className = 'stop-confirm-no';
  stopConfirmNo.textContent = 'Atšaukti';

  const stopConfirm = document.createElement('div');
  stopConfirm.className = 'stop-confirm';
  stopConfirm.hidden = true;
  stopConfirm.append(stopConfirmText, stopConfirmYes, stopConfirmNo);

  const cohostStopBox = document.createElement('div');
  cohostStopBox.className = 'cohost-stop';
  cohostStopBox.hidden = true;
  cohostStopBox.append(cohostStopButton, stopConfirm);

  const gameScreen = document.createElement('section');
  gameScreen.className = 'phone-game';
  gameScreen.dataset.screen = 'game';
  gameScreen.hidden = true;
  gameScreen.append(
    phoneTime,
    fibPrompt,
    fibHeading,
    questionPrompt,
    questionImageHint,
    lieForm,
    answerGrid,
    statusText,
    revealBox,
    cohostStopBox,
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
  scoreboardScreen.dataset.screen = 'scoreboard';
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

  // S18: the co-host starts the next game from the finished screen instead of waiting.
  const finishedCohostNote = document.createElement('p');
  finishedCohostNote.className = 'cohost-note';
  finishedCohostNote.textContent = 'Tu esi vedantysis';
  finishedCohostNote.hidden = true;

  const playAgainButton = document.createElement('button');
  playAgainButton.type = 'button';
  playAgainButton.className = 'play-again-button phone-play-again';
  playAgainButton.textContent = 'Žaisti dar kartą';
  playAgainButton.hidden = true;

  const finishedScreen = document.createElement('section');
  finishedScreen.className = 'phone-finished-screen';
  finishedScreen.dataset.screen = 'finished';
  finishedScreen.hidden = true;
  finishedScreen.append(
    finishedText,
    finishedCohostNote,
    finishedPlace,
    finishedScore.box,
    finishedWait,
    playAgainButton,
  );

  root.append(form, waiting, gameScreen, scoreboardScreen, finishedScreen);

  // Initial paint before the first `lobbyOptions` frame: the shared defaults.
  renderCohostSelection({ ...DEFAULT_LOBBY_OPTIONS, categories: [] });

  let socket: LobbySocket | null = null;
  let socketOpen = false;
  let desiredNickname: string | null = null;
  // The server owns the identity and the nickname; the phone only renders what it sends.
  let me: { playerId: string; number: number; color: string; shape: PlayerShape } | null = null;
  let myNickname: string | null = null;
  let question: PhoneQuestionMessage | null = null;
  let answeredChoice: number | null = null;
  let questionClosed = false;
  /** The player's own result of the closed question (S07); null until the reveal. */
  let phoneReveal: PhoneRevealMessage | null = null;
  let timeTimer: number | null = null;
  /** Round length seen when this question first painted; 0 until then (S08). */
  let timeDurationMs = 0;
  let phase: GamePhase = 'lobby';
  /** S18: true while this phone belongs to the room's co-host. */
  let youAreCohost = false;
  let standings: StandingEntry[] | null = null;
  // Fibbage state (S09): the current frames and this player's own actions.
  let fibLie: LieMessage | null = null;
  let fibVote: VoteMessage | null = null;
  let fibReveal: PhoneFibRevealMessage | null = null;
  let lieSubmitted = false;
  /** Normalised lower-case own lie, to block voting for an option holding it. */
  let ownLieKey: string | null = null;
  let votedOption: number | null = null;
  /** S32: the co-host's stop confirmation is open for this in-game screen. */
  let stopConfirming = false;

  /** S32/D050: a pending stop confirmation belongs to the phase where it was opened. */
  function setPhase(next: GamePhase): void {
    if (next !== phase) stopConfirming = false;
    phase = next;
  }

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
    // S18: the co-host's lobby shows the game controls instead of the waiting line.
    // B066: the controls are only live in the lobby, so a co-host phone that reloaded
    // mid-question or joined as a spectator keeps the plain waiting line.
    const showCohostControls = youAreCohost && phase === 'lobby';
    waitingText.hidden = showCohostControls;
    cohostPanel.hidden = !showCohostControls;
  }

  function showGame(): void {
    hidePanels();
    gameScreen.hidden = false;
    renderCohostStop(gameScreen);
  }

  /**
   * S32: the stop control belongs to the co-host for the whole running game, so the same
   * element is moved to the screen the co-host is looking at: the game screen during a
   * question or reveal, the scoreboard screen for the seconds between questions.
   */
  function renderCohostStop(target: HTMLElement): void {
    if (cohostStopBox.parentElement !== target) {
      // Keep the block above the player identity on the game screen.
      if (target === gameScreen) gameScreen.insertBefore(cohostStopBox, gameIdentity);
      else target.append(cohostStopBox);
    }
    refreshCohostStop();
  }

  /** S32: only the co-host gets the stop box, and it shows either the button or the prompt. */
  function refreshCohostStop(): void {
    cohostStopBox.hidden = !youAreCohost;
    cohostStopButton.hidden = stopConfirming;
    stopConfirm.hidden = !stopConfirming;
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
    // B007: a late joiner has no row in the standings, so stay in the waiting view from
    // the first scoreboard frame instead of flashing the scoreboard panel first.
    if (!hasOwnPlace(me?.playerId ?? null, standings)) {
      showWaiting();
      return;
    }
    hidePanels();
    scoreboardScreen.hidden = false;
    renderCohostStop(scoreboardScreen);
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
    // S18: the co-host gets `Žaisti dar kartą` instead of the waiting line.
    finishedWait.hidden = youAreCohost;
    finishedCohostNote.hidden = !youAreCohost;
    playAgainButton.hidden = !youAreCohost;
  }

  function renderAnswerButtons(waiting: boolean): void {
    if (question === null) return;
    answerGrid.className = 'phone-answers';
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
    hideQuestionPrompt();
  }

  /** S19: the prompt and hint are only shown while a classic question is open. */
  function hideQuestionPrompt(): void {
    questionPrompt.hidden = true;
    questionImageHint.hidden = true;
  }

  function renderGame(): void {
    showGame();
    renderIdentity(gameIdentity);
    hideFibElements();
    if (question === null || questionClosed) {
      // No answer text on the phone once the question closed; the reveal shows the
      // player's own result, and a reloaded phone without the open question only waits.
      hideQuestionPrompt();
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
    // S19/D041: the phone reads the prompt; an image question adds the hint that the
    // picture is on the TV, never the picture or its URL.
    questionPrompt.textContent = question.prompt;
    questionPrompt.hidden = false;
    questionImageHint.hidden = !question.hasImage;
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
    hideQuestionPrompt();
    // S19/S20: a fibbage image question keeps the lie prompt and adds the TV hint.
    questionImageHint.hidden = lie.hasImage !== true;
    fibHeading.hidden = false;
    fibHeading.textContent = 'Sugalvok įtikinamą melą';
    lieForm.hidden = false;
    // S20: an image fibbage question's lie timer waits for the TV's `questionReady`.
    const endsAt = lie.endsAt;
    const waiting = endsAt === null;
    lieInput.disabled = lieSubmitted || waiting;
    lieSubmit.disabled = lieSubmitted || waiting;
    answerGrid.hidden = true;
    answerGrid.replaceChildren();
    revealBox.hidden = true;
    phoneTime.hidden = waiting;
    if (waiting) {
      stopTimeDisplay();
      statusText.textContent = 'Laukiama nuotraukos';
      return;
    }
    statusText.textContent = lieSubmitted ? 'Atsakymas priimtas' : '';
    startTimeDisplay(endsAt);
  }

  function renderVote(vote: VoteMessage): void {
    showGame();
    renderIdentity(gameIdentity);
    fibPrompt.hidden = false;
    fibPrompt.textContent = vote.prompt;
    hideQuestionPrompt();
    // S19/S20: a fibbage image question keeps the vote prompt and adds the TV hint.
    questionImageHint.hidden = vote.hasImage !== true;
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
    answerGrid.className = phoneVoteGridClass(vote.options.length);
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

  function handleRoom(message: PhoneRoomMessage, roomPhase: GamePhase): void {
    if (me === null) return;
    youAreCohost = message.youAreCohost;
    if (youAreCohost && message.categories !== undefined) {
      renderCohostCategories(message.categories);
    }
    setPhase(roomPhase);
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
      cohostError.hidden = true;
      cohostStartButton.disabled = message.players.every((player) => !player.connected);
      stopConfirming = false;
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
        youAreCohost = false;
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
        stopConfirming = false;
        setPhase('lobby');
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
        // S18: the co-host's start was refused; keep the phone on the lobby controls.
        // B067: only a co-host owns that panel; any other phone falls through to the
        // join error below instead of writing into a hidden element.
        if (message.code === 'no_questions' && youAreCohost) {
          cohostError.textContent = 'Pasirinktose kategorijose nėra klausimų';
          cohostError.hidden = false;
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
        // The phone only ever receives its own room frame (S18: `youAreCohost`).
        if ('youAreCohost' in message) handleRoom(message, message.phase);
        return;
      case 'lobbyOptions':
        // S31: only the co-host phone receives the room's lobby selection.
        if (youAreCohost) applyLobbySelection(message);
        return;
      case 'question':
        setPhase('question');
        // S19: the server sends a phone the phone-shaped question (prompt + hasImage only).
        question = message as PhoneQuestionMessage;
        timeDurationMs = 0;
        answeredChoice = null;
        questionClosed = false;
        phoneReveal = null;
        renderGame();
        return;
      case 'questionReady':
        // S13/S20: an image question's or image lie phase's timer starts here.
        if (phase === 'lie' && fibLie !== null && message.index === fibLie.index) {
          fibLie = { ...fibLie, endsAt: message.endsAt };
          timeDurationMs = 0;
          renderFibFrame();
          return;
        }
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
          setPhase('reveal');
          renderGame();
        }
        return;
      case 'lie':
        setPhase('lie');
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
        setPhase('vote');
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
          setPhase('fibreveal');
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
    // S20: no lie before the image fibbage question's timer started.
    if (fibLie.endsAt === null || Date.now() >= fibLie.endsAt) return;
    const normalized = lieInput.value.trim().replace(/\s+/g, ' ');
    if (normalized === '' || [...normalized].length > 80) return;
    lieSubmitted = true;
    ownLieKey = normalized.toLowerCase();
    lieError.hidden = true;
    socket?.send({ type: 'lie', index: fibLie.index, text: normalized });
    renderLie(fibLie);
  });

  cohostStartButton.addEventListener('click', () => {
    cohostError.hidden = true;
    const selection = currentCohostSelection();
    socket?.send({
      type: 'startGame',
      mode: selection.mode,
      durationMs: selection.durationMs,
      difficulty: selection.difficulty,
      questionCount: selection.questionCount,
      categories: selectedCohostCategories(),
    });
  });

  playAgainButton.addEventListener('click', () => {
    socket?.send({ type: 'playAgain' });
  });

  cohostStopButton.addEventListener('click', () => {
    stopConfirming = true;
    refreshCohostStop();
  });

  stopConfirmNo.addEventListener('click', () => {
    stopConfirming = false;
    refreshCohostStop();
  });

  stopConfirmYes.addEventListener('click', () => {
    stopConfirming = false;
    refreshCohostStop();
    // The server ends the game and broadcasts the lobby room frame (S32).
    socket?.send({ type: 'stopGame' });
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
 * Whether a joined phone belongs in the scoreboard panel (S07, B007): its player needs a
 * row in the standings. A spectator has none, so the phone stays on the waiting panel.
 */
export function hasOwnPlace(
  playerId: string | null,
  standings: readonly StandingEntry[] | null,
): boolean {
  if (playerId === null || standings === null) return false;
  return standings.some((entry) => entry.playerId === playerId);
}

/**
 * B013: a phone vote with more than 4 options switches to a dense two-column grid, so a
 * many-player round lists every option without horizontal overflow.
 */
export function phoneVoteGridClass(optionCount: number): string {
  return optionCount > 4 ? 'phone-answers vote-many' : 'phone-answers';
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
  name.dataset.playerName = '';
  name.textContent = nickname;
  return name;
}

import encodeQR from 'qr';
import {
  DEFAULT_LOBBY_OPTIONS,
  FIBREVEAL_DURATION_MS,
  QUESTION_COUNTS,
  QUESTION_DURATIONS_MS,
  type CategoryOption,
  type DifficultyChoice,
  type FibRevealMessage,
  type GamePhase,
  type LieMessage,
  type LobbyOptionsMessage,
  type LobbySelection,
  type PlayerView,
  type ProgressMessage,
  type QuestionMessage,
  type QuestionReadyMessage,
  type RevealMessage,
  type ScoreboardMessage,
  type ServerMessage,
  type StandingEntry,
  type TvRoomMessage,
  type VoteMessage,
} from '../../shared/protocol.js';
import { createAvatar, createNumberBadge } from '../shared/avatar.js';
import { choiceLetter } from '../shared/choice.js';
import { createParticleLayer, prefersReducedMotion } from '../shared/particles.js';
import { openLobbySocket, type LobbySocket } from '../shared/socket.js';
import {
  PULSE_AT_MS,
  answerIn,
  cueFor,
  fail,
  fanfare,
  fibReveal as fibRevealChord,
  finalBeep,
  isMuted,
  pointTick,
  revealCueFor,
  roundStart,
  scoreboard as scoreboardWhoosh,
  setMuted,
  success,
  tick,
  timerLevelFor,
  unlock,
  warning,
  type CueName,
} from '../shared/sound.js';

interface InfoResponse {
  roomCode: string | null;
  lanUrl: string;
  questionCount: number;
}

type Screen =
  | 'lobby'
  | 'question'
  | 'reveal'
  | 'lie'
  | 'vote'
  | 'fibreveal'
  | 'scoreboard'
  | 'finished';
type TileState = 'neutral' | 'correct' | 'wrong' | 'dimmed';
type TimerBox = ReturnType<typeof createTimer>;

const RECONNECT_DELAY_MS = 1500;
const SCOREBOARD_TOP_COUNT = 5;
/** S10: the scoreboard counts each score up from its previous value over this long. */
const SCORE_COUNT_MS = 400;
const POINT_TICK_GAP_MS = 130;

/** The TV: lobby, question with countdown and tiles, reveal, scoreboard, podium. */
export function mountTvView(root: HTMLElement): void {
  root.classList.add('tv');

  const title = document.createElement('h1');
  title.className = 'tv-title';
  title.textContent = 'Kvizeris';

  const fullscreenButton = document.createElement('button');
  fullscreenButton.type = 'button';
  fullscreenButton.className = 'fullscreen-button';
  fullscreenButton.textContent = 'Visas ekranas';
  if (!document.fullscreenEnabled) fullscreenButton.hidden = true;

  // Speaker toggle (S08): visible in the lobby and during the game.
  const soundButton = document.createElement('button');
  soundButton.type = 'button';
  soundButton.className = 'sound-button';

  // S32/D050: stops the running game and returns the room to the lobby. Hidden in the
  // lobby and at `finished`, where the host already has `Pradėti žaidimą` / `Dar kartą?`.
  const stopButton = document.createElement('button');
  stopButton.type = 'button';
  stopButton.className = 'stop-button';
  stopButton.textContent = 'Sustabdyti žaidimą';
  stopButton.hidden = true;

  const topbarControls = document.createElement('div');
  topbarControls.className = 'tv-controls';
  topbarControls.append(stopButton, soundButton, fullscreenButton);

  const topbar = document.createElement('div');
  topbar.className = 'tv-topbar';
  topbar.append(title, topbarControls);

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

  // Lobby settings (S07, S09, S16, S31): the selection lives on the server. The TV sends
  // `setLobbyOptions` on every change and renders the controls from `lobbyOptions`.
  const modeLabel = document.createElement('p');
  modeLabel.className = 'label';
  modeLabel.textContent = 'Žaidimo režimas';

  const modeRow = document.createElement('div');
  modeRow.className = 'mode-row';

  /** The last selection shown; null until the server's `lobbyOptions` frame lands. */
  let lobbySelection: LobbySelection | null = null;

  const modeButtons = (['classic', 'fibbage'] as const).map((mode) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mode-button';
    button.textContent = mode === 'classic' ? 'Klasika' : 'Fibbage';
    button.addEventListener('click', () =>
      chooseLobbySelection({ ...currentSelection(), mode }),
    );
    modeRow.append(button);
    return { mode, button };
  });

  const modeGroup = document.createElement('div');
  modeGroup.className = 'setting-group';
  modeGroup.append(modeLabel, modeRow);

  const durationLabel = document.createElement('p');
  durationLabel.className = 'label';
  durationLabel.textContent = 'Trukmė';

  const durationRow = document.createElement('div');
  durationRow.className = 'duration-row';

  const durationButtons = QUESTION_DURATIONS_MS.map((durationMs) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'duration-button';
    button.textContent = `${durationMs / 1000} s`;
    button.addEventListener('click', () =>
      chooseLobbySelection({ ...currentSelection(), durationMs }),
    );
    durationRow.append(button);
    return { durationMs, button };
  });

  const durationGroup = document.createElement('div');
  durationGroup.className = 'setting-group';
  durationGroup.append(durationLabel, durationRow);

  // S16: difficulty choice; `Visa` (mixed) plays every difficulty.
  const difficultyLabel = document.createElement('p');
  difficultyLabel.className = 'label';
  difficultyLabel.textContent = 'Sudėtingumas';

  const difficultyRow = document.createElement('div');
  difficultyRow.className = 'difficulty-row';

  const difficultyOptions: ReadonlyArray<{ value: DifficultyChoice; label: string }> = [
    { value: 'mixed', label: 'Visa' },
    { value: 'easy', label: 'Lengva' },
    { value: 'medium', label: 'Vidutinė' },
    { value: 'hard', label: 'Sunki' },
  ];

  const difficultyButtons = difficultyOptions.map((option) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'difficulty-button';
    button.textContent = option.label;
    button.addEventListener('click', () =>
      chooseLobbySelection({ ...currentSelection(), difficulty: option.value }),
    );
    difficultyRow.append(button);
    return { value: option.value, button };
  });

  const difficultyGroup = document.createElement('div');
  difficultyGroup.className = 'setting-group';
  difficultyGroup.append(difficultyLabel, difficultyRow);

  // S16: how many questions the round plays; the server caps it at the pool size.
  const countLabel = document.createElement('p');
  countLabel.className = 'label';
  countLabel.textContent = 'Klausimų skaičius';

  const countRow = document.createElement('div');
  countRow.className = 'count-row';

  const countButtons = QUESTION_COUNTS.map((questionCount) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'count-button';
    button.textContent = String(questionCount);
    button.addEventListener('click', () =>
      chooseLobbySelection({ ...currentSelection(), questionCount }),
    );
    countRow.append(button);
    return { questionCount, button };
  });

  /** The selection to build the next `setLobbyOptions` frame from. */
  function currentSelection(): LobbySelection {
    if (lobbySelection !== null) return lobbySelection;
    return {
      ...DEFAULT_LOBBY_OPTIONS,
      categories: categoryBoxes.map((entry) => entry.slug),
    };
  }

  /** Optimistic paint; the server's `lobbyOptions` frame reconciles it (S31). */
  function chooseLobbySelection(next: LobbySelection): void {
    lobbySelection = next;
    renderLobbySelection(next);
    socket?.send({ type: 'setLobbyOptions', ...next, categories: [...next.categories] });
  }

  /** Paints every lobby control from one room selection (S31, D049). */
  function renderLobbySelection(selection: LobbySelection): void {
    for (const entry of modeButtons) {
      const selected = entry.mode === selection.mode;
      entry.button.classList.toggle('selected', selected);
      entry.button.setAttribute('aria-pressed', String(selected));
    }
    for (const entry of durationButtons) {
      const selected = entry.durationMs === selection.durationMs;
      entry.button.classList.toggle('selected', selected);
      entry.button.setAttribute('aria-pressed', String(selected));
    }
    for (const entry of difficultyButtons) {
      const selected = entry.value === selection.difficulty;
      entry.button.classList.toggle('selected', selected);
      entry.button.setAttribute('aria-pressed', String(selected));
    }
    for (const entry of countButtons) {
      const selected = entry.questionCount === selection.questionCount;
      entry.button.classList.toggle('selected', selected);
      entry.button.setAttribute('aria-pressed', String(selected));
    }
    for (const entry of categoryBoxes) {
      entry.box.checked = selection.categories.includes(entry.slug);
    }
  }

  const countGroup = document.createElement('div');
  countGroup.className = 'setting-group';
  countGroup.append(countLabel, countRow);

  const categoriesLabel = document.createElement('p');
  categoriesLabel.className = 'label';
  categoriesLabel.textContent = 'Kategorijos';

  const categoryList = document.createElement('div');
  categoryList.className = 'category-list';

  const categoriesGroup = document.createElement('div');
  categoriesGroup.className = 'setting-group';
  categoriesGroup.append(categoriesLabel, categoryList);

  const settings = document.createElement('div');
  settings.className = 'lobby-settings';
  settings.append(modeGroup, durationGroup, difficultyGroup, countGroup, categoriesGroup);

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

  // S33/D051: error-recovery control on the lobby only. The server clears every room and
  // re-executes itself; the socket then drops and connect() brings the TV back into a
  // fresh room on the new process. A confirmation step guards against a misclick.
  const restartButton = document.createElement('button');
  restartButton.type = 'button';
  restartButton.className = 'restart-button';
  restartButton.textContent = 'Perkrauti serverį';

  const restartConfirmText = document.createElement('p');
  restartConfirmText.className = 'restart-confirm-text';
  restartConfirmText.textContent = 'Tikrai perkrauti serverį?';

  const restartConfirmYes = document.createElement('button');
  restartConfirmYes.type = 'button';
  restartConfirmYes.className = 'restart-confirm-yes';
  restartConfirmYes.textContent = 'Taip, perkrauti';

  const restartConfirmNo = document.createElement('button');
  restartConfirmNo.type = 'button';
  restartConfirmNo.className = 'restart-confirm-no';
  restartConfirmNo.textContent = 'Atšaukti';

  const restartConfirmButtons = document.createElement('div');
  restartConfirmButtons.className = 'restart-confirm-buttons';
  restartConfirmButtons.append(restartConfirmYes, restartConfirmNo);

  const restartConfirm = document.createElement('div');
  restartConfirm.className = 'restart-confirm';
  restartConfirm.hidden = true;
  restartConfirm.append(restartConfirmText, restartConfirmButtons);

  const restartBox = document.createElement('div');
  restartBox.className = 'tv-restart';
  restartBox.append(restartButton, restartConfirm);

  joinPanel.append(codeLabel, codeText, qrBox, joinUrlText, restartBox);

  const playersPanel = document.createElement('section');
  playersPanel.className = 'panel players-panel';
  playersPanel.append(countText, playerList, settings, startButton, lobbyError);

  const lobbyScreen = document.createElement('div');
  lobbyScreen.className = 'tv-lobby';
  lobbyScreen.dataset.screen = 'lobby';
  lobbyScreen.append(joinPanel, playersPanel);

  // Question screen -------------------------------------------------------

  const questionCounter = document.createElement('p');
  questionCounter.className = 'question-counter';

  const timer = createTimer();
  const timerRow = document.createElement('div');
  timerRow.className = 'question-top';
  timerRow.append(questionCounter);

  // S10: a one-line greeting on the first question only.
  const questionBanner = document.createElement('p');
  questionBanner.className = 'question-banner';
  questionBanner.hidden = true;

  const promptText = document.createElement('h2');
  promptText.className = 'question-prompt';

  // S13: the image of an image question sits in its own solid panel; the label shows
  // when the picture could not be loaded and the round still runs.
  const questionImage = document.createElement('img');
  questionImage.className = 'question-image';
  questionImage.alt = '';
  questionImage.hidden = true;

  const questionImageError = document.createElement('p');
  questionImageError.className = 'question-image-error';
  questionImageError.textContent = 'Nuotrauka neįkelta';
  questionImageError.hidden = true;

  const questionMedia = document.createElement('figure');
  questionMedia.className = 'question-media';
  questionMedia.hidden = true;
  questionMedia.append(questionImage, questionImageError);

  const tilesGrid = document.createElement('div');
  tilesGrid.className = 'answer-grid tv-answers';

  const answeredCount = document.createElement('p');
  answeredCount.className = 'answered-count';
  // B047: hidden until the server's first `progress` frame reports a participant total.
  answeredCount.hidden = true;

  // One chip per player, dimmed until that player has answered (S07).
  const playerChips = document.createElement('ul');
  playerChips.className = 'player-chips';

  const questionScreen = document.createElement('section');
  questionScreen.className = 'screen question-screen';
  questionScreen.dataset.screen = 'question';
  // S26/D048 (B073): the timer bar is its own row spanning the full game width.
  questionScreen.append(
    timerRow,
    timer.box,
    questionBanner,
    promptText,
    questionMedia,
    tilesGrid,
    answeredCount,
    playerChips,
  );

  // Fibbage lie screen (S09): prompt with the blank and the countdown. --------

  const fibLieTimer = createTimer();
  const fibLieCounter = document.createElement('p');
  fibLieCounter.className = 'question-counter';
  const fibLieTop = document.createElement('div');
  fibLieTop.className = 'question-top';
  fibLieTop.append(fibLieCounter);

  const fibLiePrompt = document.createElement('h2');
  fibLiePrompt.className = 'question-prompt';

  // S20: the image of a fibbage image question sits in the same solid panel as the
  // classic question image; the label shows when it could not be loaded.
  const fibLieImage = document.createElement('img');
  fibLieImage.className = 'question-image';
  fibLieImage.alt = '';
  fibLieImage.hidden = true;

  const fibLieImageError = document.createElement('p');
  fibLieImageError.className = 'question-image-error';
  fibLieImageError.textContent = 'Nuotrauka neįkelta';
  fibLieImageError.hidden = true;

  const fibLieMedia = document.createElement('figure');
  fibLieMedia.className = 'question-media';
  fibLieMedia.hidden = true;
  fibLieMedia.append(fibLieImage, fibLieImageError);

  const fibLieScreen = document.createElement('section');
  fibLieScreen.className = 'screen lie-screen';
  fibLieScreen.dataset.screen = 'lie';
  fibLieScreen.append(fibLieTop, fibLieTimer.box, fibLiePrompt, fibLieMedia);

  // Fibbage vote screen (S09): anonymous options plus the truth question. ----

  const fibVoteTimer = createTimer();
  const fibVoteCounter = document.createElement('p');
  fibVoteCounter.className = 'question-counter';
  const fibVoteTop = document.createElement('div');
  fibVoteTop.className = 'question-top';
  fibVoteTop.append(fibVoteCounter);

  const fibVoteHeading = document.createElement('h2');
  fibVoteHeading.className = 'fib-vote-heading';
  fibVoteHeading.textContent = 'Tai tiesa ar kažkieno melas?';

  const fibVotePrompt = document.createElement('p');
  fibVotePrompt.className = 'fib-prompt';

  // S20: the image stays on screen during the vote phase.
  const fibVoteImage = document.createElement('img');
  fibVoteImage.className = 'question-image';
  fibVoteImage.alt = '';
  fibVoteImage.hidden = true;

  const fibVoteMedia = document.createElement('figure');
  fibVoteMedia.className = 'question-media';
  fibVoteMedia.hidden = true;
  fibVoteMedia.append(fibVoteImage);

  const fibVoteOptions = document.createElement('div');
  fibVoteOptions.className = 'answer-grid tv-answers';

  const fibVoteScreen = document.createElement('section');
  fibVoteScreen.className = 'screen vote-screen';
  fibVoteScreen.dataset.screen = 'vote';
  fibVoteScreen.append(
    fibVoteTop,
    fibVoteTimer.box,
    fibVoteHeading,
    fibVotePrompt,
    fibVoteMedia,
    fibVoteOptions,
  );

  // Fibbage reveal screen (S09): truth in green, lies with authors and votes. -

  // S26: the reveal screen carries the same timer bar, driven by a display-only countdown.
  const fibRevealTimer = createTimer();

  const fibRevealHeading = document.createElement('h2');
  fibRevealHeading.className = 'reveal-heading';
  fibRevealHeading.textContent = 'Teisingas atsakymas';

  const fibRevealPrompt = document.createElement('p');
  fibRevealPrompt.className = 'fib-prompt';

  // S20: the image stays on screen during the fibreveal.
  const fibRevealImage = document.createElement('img');
  fibRevealImage.className = 'question-image';
  fibRevealImage.alt = '';
  fibRevealImage.hidden = true;

  const fibRevealMedia = document.createElement('figure');
  fibRevealMedia.className = 'question-media';
  fibRevealMedia.hidden = true;
  fibRevealMedia.append(fibRevealImage);

  const fibRevealOptions = document.createElement('ul');
  fibRevealOptions.className = 'fib-options';

  const fibRevealPoints = document.createElement('ul');
  fibRevealPoints.className = 'reveal-points';

  const fibRevealScreen = document.createElement('section');
  fibRevealScreen.className = 'screen fibreveal-screen';
  fibRevealScreen.dataset.screen = 'fibreveal';
  fibRevealScreen.append(
    fibRevealTimer.box,
    fibRevealHeading,
    fibRevealPrompt,
    fibRevealMedia,
    fibRevealOptions,
    fibRevealPoints,
  );

  // Reveal screen ---------------------------------------------------------

  const revealHeading = document.createElement('h2');
  revealHeading.className = 'reveal-heading';
  revealHeading.textContent = 'Teisingas atsakymas';

  // S13: an image question keeps its picture beside the correct tile during the reveal.
  const revealImage = document.createElement('img');
  revealImage.className = 'question-image';
  revealImage.alt = '';
  revealImage.hidden = true;

  const revealMedia = document.createElement('figure');
  revealMedia.className = 'question-media';
  revealMedia.hidden = true;
  revealMedia.append(revealImage);

  const revealTiles = document.createElement('div');
  revealTiles.className = 'answer-grid tv-answers';

  const revealPoints = document.createElement('ul');
  revealPoints.className = 'reveal-points';

  const revealScreen = document.createElement('section');
  revealScreen.className = 'screen reveal-screen';
  revealScreen.dataset.screen = 'reveal';
  revealScreen.append(revealHeading, revealMedia, revealTiles, revealPoints);

  // Scoreboard screen -----------------------------------------------------

  const scoreboardHeading = document.createElement('h2');
  scoreboardHeading.className = 'scoreboard-heading';
  scoreboardHeading.textContent = 'Rezultatai';

  const scoreboardCountdownLabel = document.createElement('span');
  scoreboardCountdownLabel.className = 'scoreboard-countdown-label';
  scoreboardCountdownLabel.textContent = 'Kitas klausimas!';

  const scoreboardCountdownValue = document.createElement('span');
  scoreboardCountdownValue.className = 'scoreboard-countdown-value';
  scoreboardCountdownValue.textContent = '0';

  const scoreboardCountdown = document.createElement('div');
  scoreboardCountdown.className = 'scoreboard-countdown';
  scoreboardCountdown.append(scoreboardCountdownLabel, scoreboardCountdownValue);

  const scoreboardTop = document.createElement('div');
  scoreboardTop.className = 'scoreboard-top';
  scoreboardTop.append(scoreboardHeading, scoreboardCountdown);

  const scoreboardList = document.createElement('ol');
  scoreboardList.className = 'scoreboard-list';

  const scoreboardScreen = document.createElement('section');
  scoreboardScreen.className = 'screen scoreboard-screen';
  scoreboardScreen.dataset.screen = 'scoreboard';
  scoreboardScreen.append(scoreboardTop, scoreboardList);

  // Finished screen -------------------------------------------------------

  const finishedHeading = document.createElement('h2');
  finishedHeading.className = 'finished-heading';
  finishedHeading.textContent = 'Laimėtojas!';

  const winnerName = document.createElement('p');
  winnerName.className = 'winner-name';

  const podium = document.createElement('div');
  podium.className = 'podium';

  const fullStandings = document.createElement('ol');
  fullStandings.className = 'standings-list';

  const playAgainButton = document.createElement('button');
  playAgainButton.type = 'button';
  playAgainButton.className = 'play-again-button';
  playAgainButton.textContent = 'Dar kartą?';

  const finishedScreen = document.createElement('section');
  finishedScreen.className = 'screen finished-screen';
  finishedScreen.dataset.screen = 'finished';
  finishedScreen.append(finishedHeading, winnerName, podium, fullStandings, playAgainButton);

  root.append(
    topbar,
    lobbyScreen,
    questionScreen,
    fibLieScreen,
    fibVoteScreen,
    fibRevealScreen,
    revealScreen,
    scoreboardScreen,
    finishedScreen,
  );

  // S10: the particle canvas is created lazily on the first effect, over the TV only.
  const particles = createParticleLayer(root);

  const screenElements: Record<Screen, HTMLElement> = {
    lobby: lobbyScreen,
    question: questionScreen,
    lie: fibLieScreen,
    vote: fibVoteScreen,
    fibreveal: fibRevealScreen,
    reveal: revealScreen,
    scoreboard: scoreboardScreen,
    finished: finishedScreen,
  };

  // State -----------------------------------------------------------------

  let screen: Screen = 'lobby';
  let currentPhase: GamePhase = 'lobby';
  let lanUrl: string | null = null;
  let room: TvRoomMessage | null = null;
  let question: QuestionMessage | null = null;
  let reveal: RevealMessage | null = null;
  let fibLie: LieMessage | null = null;
  let fibVote: VoteMessage | null = null;
  let fibReveal: FibRevealMessage | null = null;
  let scoreboard: ScoreboardMessage | null = null;
  let progress: ProgressMessage = { type: 'progress', answered: 0, total: 0, answeredIds: [] };
  let socket: LobbySocket | null = null;
  let renderedJoinUrl: string | null = null;
  let renderedCategoryKey = '';
  let categoryBoxes: Array<{ slug: string; box: HTMLInputElement }> = [];
  let countdownFrame = 0;
  let scoreboardFrame = 0;
  let scoreCountFrame = 0;
  /** S13: bumps on every question, so a late image load of an old question is dropped. */
  let imageToken = 0;
  /** S13: the question index whose `imageReady` this TV still owes the server. */
  let awaitingImageIndex: number | null = null;
  /** S20: the same guard for the lie phase's image of an image fibbage question. */
  let fibLieImageToken = 0;
  let awaitingLieImageIndex: number | null = null;
  let revealImageToken = 0;
  /** S33: true while the restart confirmation is open (lobby only). */
  let restartConfirming = false;
  /** The score each player showed last, so the next scoreboard counts up from it (S10). */
  const shownScores = new Map<string, number>();
  /** S20: the still image slots of the vote and fibreveal screens. */
  const fibVoteSlot = createFibImageSlot(fibVoteImage, fibVoteMedia);
  const fibRevealSlot = createFibImageSlot(fibRevealImage, fibRevealMedia);

  /** S33: the lobby shows the button or the confirmation, never both. */
  function renderRestartConfirm(): void {
    restartButton.hidden = restartConfirming;
    restartConfirm.hidden = !restartConfirming;
  }

  function showScreen(next: Screen): void {
    const changed = screen !== next;
    screen = next;
    title.hidden = next !== 'lobby';
    stopButton.hidden = next === 'lobby' || next === 'finished';
    if (next !== 'lobby' && restartConfirming) {
      restartConfirming = false;
      renderRestartConfirm();
    }
    for (const [name, element] of Object.entries(screenElements)) {
      element.hidden = name !== next;
    }
    if (!changed) return;
    // S10: effects belong to one screen; a new screen starts with an empty canvas.
    stopScoreCount();
    particles.clear();
    if (next === 'lobby') particles.startAmbient();
    // B040: an image question waits for `questionReady`; its round-start cue plays there.
    if (next === 'question' && !questionAwaitsReady(question)) roundStart();
    // S20: the same holds for the lie phase of an image fibbage question.
    if (next === 'lie' && !lieAwaitsReady(fibLie)) roundStart();
    if (next === 'scoreboard') scoreboardWhoosh();
    if (next === 'fibreveal') fibRevealChord();
    enterScreen(screenElements[next]);
  }

  /** Restarts the short slide/fade the stylesheet gives `.screen-enter`. */
  function enterScreen(element: HTMLElement): void {
    element.classList.remove('screen-enter');
    void element.offsetWidth;
    element.classList.add('screen-enter');
  }

  function renderPlayers(players: PlayerView[]): void {
    playerList.replaceChildren();
    for (const player of players) {
      const item = document.createElement('li');
      item.className = player.cohost ? 'player-row is-cohost' : 'player-row';
      item.append(
        createNumberBadge(player.number),
        createAvatar(player.shape, player.color, 48),
        createPlayerName(player.nickname),
      );
      if (player.cohost) {
        // S18: the room's co-host is marked on the row.
        const tag = document.createElement('span');
        tag.className = 'cohost-tag';
        tag.textContent = 'Vedantysis';
        item.append(tag);
      }
      const cohostButton = document.createElement('button');
      cohostButton.type = 'button';
      cohostButton.className = player.cohost ? 'cohost-button is-clear' : 'cohost-button';
      cohostButton.textContent = player.cohost ? 'Nuimti' : 'Vedantysis';
      cohostButton.setAttribute('aria-pressed', String(player.cohost));
      cohostButton.addEventListener('click', () => {
        socket?.send({ type: 'setCohost', playerId: player.cohost ? null : player.playerId });
      });
      item.append(cohostButton);
      playerList.append(item);
    }
  }

  /**
   * One checkbox per pack category. Rebuilt only when the pack's category list changes;
   * the ticks themselves come from the room's lobby selection (S31).
   */
  function renderCategoryOptions(categories: CategoryOption[]): void {
    const key = categories.map((option) => option.slug).join('|');
    if (key === renderedCategoryKey) return;
    renderedCategoryKey = key;
    categoryBoxes = [];
    categoryList.replaceChildren();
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
        const base = currentSelection();
        const categories = box.checked
          ? [...base.categories.filter((slug) => slug !== option.slug), option.slug]
          : base.categories.filter((slug) => slug !== option.slug);
        chooseLobbySelection({ ...base, categories });
      });

      const name = document.createElement('span');
      name.className = 'category-name';
      // Category labels come from the pack; always text nodes, never HTML.
      name.textContent = option.label;

      label.append(box, name);
      categoryList.append(label);
      categoryBoxes.push({ slug: option.slug, box });
    }
    categoriesGroup.hidden = categories.length === 0;
  }

  function updateProgressCount(): void {
    // B047: the TV cannot know the participant count before the first `progress` frame, so
    // the counter stays hidden instead of showing `Atsakė 0 iš 0` for one frame.
    answeredCount.hidden = progress.total === 0;
    if (progress.total === 0) return;
    answeredCount.textContent = `Atsakė ${progress.answered} iš ${progress.total}`;
  }

  /** One chip per connected player: dimmed until answered, lit with a check after. */
  function renderPlayerChips(): void {
    playerChips.replaceChildren();
    if (room === null) return;
    const answered = new Set(progress.answeredIds);
    const players = room.players
      .filter((player) => player.connected)
      .sort((left, right) => left.number - right.number);
    for (const player of players) {
      const hasAnswered = answered.has(player.playerId);
      const item = document.createElement('li');
      item.className = hasAnswered ? 'player-chip answered' : 'player-chip';
      // The player's hue, applied by CSS on the answered chip only.
      item.style.setProperty('--chip-hue', player.color);
      item.append(createNumberBadge(player.number), createPlayerName(player.nickname));
      if (hasAnswered) {
        const tick = document.createElement('span');
        tick.className = 'player-chip-tick';
        tick.textContent = '✓';
        tick.setAttribute('aria-label', 'Atsakė');
        item.append(tick);
      }
      playerChips.append(item);
    }
  }

  function applyRoom(message: TvRoomMessage): void {
    room = message;
    currentPhase = message.phase;
    const connected = message.players.filter((player) => player.connected);
    codeText.textContent = message.code;
    countText.textContent = `Žaidėjai: ${connected.length}/${message.maxPlayers}`;
    countText.dataset.playerCount = String(connected.length);
    renderPlayers(connected);
    renderCategoryOptions(message.categories);
    startButton.disabled = connected.length === 0;
    // A roster change mid-question updates the player chips at the bottom.
    if (screen === 'question') renderPlayerChips();

    if (lanUrl !== null) {
      const joinUrl = `${lanUrl}j/${message.code}`;
      joinUrlText.textContent = joinUrl;
      if (joinUrl !== renderedJoinUrl) {
        renderedJoinUrl = joinUrl;
        qrBox.innerHTML = encodeQR(joinUrl, 'svg', { scale: 8, border: 2 });
      }
    }

    if (message.phase === 'lobby') {
      // S31: the server resets the lobby selection on return to `lobby` and broadcasts
      // it in `lobbyOptions`; the TV no longer resets any control locally.
      stopCountdown();
      stopScoreboardCountdown();
      stopScoreCount();
      shownScores.clear();
      scoreboard = null;
      question = null;
      reveal = null;
      fibLie = null;
      fibVote = null;
      fibReveal = null;
      clearQuestionImage();
      clearFibImages();
      showScreen('lobby');
      return;
    }
    if (message.phase === 'finished') {
      stopCountdown();
      stopScoreboardCountdown();
      showScreen('finished');
      renderFinished();
      return;
    }
    if (message.phase === 'scoreboard') {
      stopCountdown();
      showScreen('scoreboard');
      renderScoreboard();
      return;
    }
    // A roster change during a reveal updates the player names beside the points.
    if (screen === 'reveal') renderReveal();
    if (screen === 'fibreveal') renderFibRevealPoints();
  }

  function handleQuestion(message: QuestionMessage): void {
    stopScoreboardCountdown();
    stopCountdown();
    question = message;
    reveal = null;
    // B005: never seed the total from every connected player (that counts spectators);
    // the server's progress frame lands right after this one and counts participants only.
    progress = { type: 'progress', answered: 0, total: 0, answeredIds: [] };
    showScreen('question');
    questionCounter.textContent = `Klausimas ${message.index + 1} iš ${message.total}`;
    // S10: the greeting shows on the first question only.
    questionBanner.textContent = 'Pasiruošę? Pradedam!';
    questionBanner.hidden = message.index !== 0;
    promptText.textContent = message.prompt;
    tilesGrid.replaceChildren(
      ...message.choices.map((choice, index) => createTile(choice, index, 'neutral')),
    );
    updateProgressCount();
    renderPlayerChips();
    // S13: `endsAt: null` means an image question whose timer starts on `questionReady`.
    resetTimerIdle(message.endsAt === null);
    loadQuestionImage(message);
    if (message.endsAt !== null) {
      startCountdown(message.endsAt, durationEstimateMs(message.endsAt));
    }
  }

  /**
   * S13: loads the image of an image question and reports it painted (D033). Without an
   * image the frame is hidden. A failed load shows the label and reports `failed: true`.
   */
  function loadQuestionImage(message: QuestionMessage): void {
    const token = ++imageToken;
    awaitingImageIndex = null;
    questionImage.hidden = true;
    questionImageError.hidden = true;
    questionImage.removeAttribute('src');
    questionMedia.hidden = message.imageUrl === undefined;
    questionScreen.classList.toggle('has-image', message.imageUrl !== undefined);
    const url = message.imageUrl;
    if (url === undefined) return;

    const expectIndex = message.index;
    // A TV that reconnected mid-question gets the running deadline in `endsAt`: no report.
    const report = message.endsAt === null;
    if (report) awaitingImageIndex = expectIndex;
    questionImage.alt = message.imageAlt ?? message.prompt;
    void waitForPaintedImage(questionImage, url).then((ok) => {
      if (token !== imageToken) return;
      questionImage.hidden = !ok;
      if (!ok) questionImage.removeAttribute('src');
      questionImageError.hidden = ok;
      if (!report || awaitingImageIndex !== expectIndex) return;
      awaitingImageIndex = null;
      socket?.send(
        ok
          ? { type: 'imageReady', index: expectIndex }
          : { type: 'imageReady', index: expectIndex, failed: true },
      );
    });
  }

  /** S13: the server started the timer of an image question; the bar and cue start now. */
  function handleQuestionReady(message: QuestionReadyMessage): void {
    // S20: an image fibbage question starts its lie timer on this frame too.
    if (screen === 'lie' && fibLie !== null && fibLie.index === message.index) {
      if (awaitingLieImageIndex === message.index) awaitingLieImageIndex = null;
      const waitedForImage = lieAwaitsReady(fibLie);
      fibLie = { ...fibLie, endsAt: message.endsAt };
      if (waitedForImage) roundStart();
      startCountdown(message.endsAt, durationEstimateMs(message.endsAt), fibLieTimer);
      return;
    }
    if (question === null || question.index !== message.index) return;
    if (awaitingImageIndex === message.index) awaitingImageIndex = null;
    const waitedForImage = questionAwaitsReady(question);
    question = { ...question, endsAt: message.endsAt };
    // B040: the round-start cue belongs to the moment the image question's timer starts.
    if (waitedForImage) roundStart();
    startCountdown(message.endsAt, durationEstimateMs(message.endsAt));
  }

  /** Drops a pending image load (lobby) so its late result never touches the screen. */
  function clearQuestionImage(): void {
    imageToken += 1;
    awaitingImageIndex = null;
    questionImage.hidden = true;
    questionImageError.hidden = true;
    questionImage.removeAttribute('src');
    questionMedia.hidden = true;
    questionScreen.classList.remove('has-image');
  }

  /** S20: drops the pending lie image load and hides the fibbage images on return to lobby. */
  function clearFibImages(): void {
    fibLieImageToken += 1;
    awaitingLieImageIndex = null;
    fibLieImage.hidden = true;
    fibLieImageError.hidden = true;
    fibLieImage.removeAttribute('src');
    fibLieMedia.hidden = true;
    fibLieScreen.classList.remove('has-image');
    fibVoteSlot.render(undefined, '');
    fibVoteScreen.classList.remove('has-image');
    fibRevealSlot.render(undefined, '');
    fibRevealScreen.classList.remove('has-image');
  }

  /**
   * S20: loads the image of an image fibbage question into the lie screen and reports it
   * painted (or failed) when the lie timer is still waiting for `questionReady`.
   */
  function loadLieImage(message: LieMessage): void {
    const token = ++fibLieImageToken;
    awaitingLieImageIndex = null;
    fibLieImage.hidden = true;
    fibLieImageError.hidden = true;
    fibLieImage.removeAttribute('src');
    fibLieMedia.hidden = message.imageUrl === undefined;
    fibLieScreen.classList.toggle('has-image', message.imageUrl !== undefined);
    const url = message.imageUrl;
    if (url === undefined) return;

    const expectIndex = message.index;
    // A TV that reconnected mid-lie gets the running deadline in `endsAt`: no report.
    const report = message.endsAt === null;
    if (report) awaitingLieImageIndex = expectIndex;
    fibLieImage.alt = message.imageAlt ?? message.prompt;
    void waitForPaintedImage(fibLieImage, url).then((ok) => {
      if (token !== fibLieImageToken) return;
      fibLieImage.hidden = !ok;
      if (!ok) fibLieImage.removeAttribute('src');
      fibLieImageError.hidden = ok;
      if (!report || awaitingLieImageIndex !== expectIndex) return;
      awaitingLieImageIndex = null;
      socket?.send(
        ok
          ? { type: 'imageReady', index: expectIndex }
          : { type: 'imageReady', index: expectIndex, failed: true },
      );
    });
  }

  /** S20: one still image slot (vote, fibreveal) with its own load token. */
  function createFibImageSlot(
    img: HTMLImageElement,
    media: HTMLElement,
  ): { render(url: string | undefined, alt: string): void } {
    const slot = {
      token: 0,
      render(url: string | undefined, alt: string): void {
        const token = ++slot.token;
        img.hidden = true;
        media.hidden = url === undefined;
        if (url === undefined) {
          img.removeAttribute('src');
          return;
        }
        img.alt = alt;
        const sameUrl = img.getAttribute('src') === url;
        if (sameUrl && img.complete && img.naturalWidth > 0) {
          img.hidden = false;
          return;
        }
        void waitForPaintedImage(img, url).then((ok) => {
          if (token !== slot.token) return;
          img.hidden = !ok;
          media.hidden = !ok;
          if (!ok) img.removeAttribute('src');
        });
      },
    };
    return slot;
  }

  /** S26: bar state before the timer runs: empty track, a dash instead of a number. */
  function resetTimerIdle(waiting: boolean, target: TimerBox = timer): void {
    if (!waiting) return;
    target.progress.style.width = '0%';
    target.value.textContent = '–';
    delete target.box.dataset.level;
    target.box.classList.remove('timer-pulse');
  }

  /** S13: the reveal keeps the picture of an image question next to the correct tile. */
  function renderRevealImage(url: string | undefined, alt: string): void {
    const token = ++revealImageToken;
    revealImage.hidden = true;
    revealMedia.hidden = url === undefined;
    if (url === undefined) {
      revealImage.removeAttribute('src');
      return;
    }
    revealImage.alt = alt;
    const sameUrl = revealImage.getAttribute('src') === url;
    if (sameUrl && revealImage.complete && revealImage.naturalWidth > 0) {
      revealImage.hidden = false;
      return;
    }
    void waitForPaintedImage(revealImage, url).then((ok) => {
      if (token !== revealImageToken) return;
      revealImage.hidden = !ok;
      revealMedia.hidden = !ok;
      if (!ok) revealImage.removeAttribute('src');
    });
  }

  function handleProgress(message: ProgressMessage): void {
    const previous = progress;
    progress = message;
    if (screen === 'question') {
      updateProgressCount();
      renderPlayerChips();
      // S10: one short blip per answer; `answerIn` itself throttles to 150 ms.
      if (message.answeredIds.length > previous.answeredIds.length) answerIn();
    }
  }

  function handleReveal(message: RevealMessage): void {
    stopCountdown();
    reveal = message;
    renderRevealImage(message.imageUrl, message.imageAlt ?? question?.prompt ?? '');
    showScreen('reveal');
    renderReveal();
    const cue = revealCueFor(message.counts, message.correctIndex);
    if (cue !== null) playCue(cue);
    // S10: confetti when at least one answer was right.
    if ((message.counts[message.correctIndex] ?? 0) > 0) particles.burst('confetti');
  }

  function handleLie(message: LieMessage): void {
    stopScoreboardCountdown();
    fibLie = message;
    fibVote = null;
    fibReveal = null;
    showScreen('lie');
    fibLieCounter.textContent = `Klausimas ${message.index + 1} iš ${message.total}`;
    fibLiePrompt.textContent = message.prompt;
    loadLieImage(message);
    // S20: an image fibbage question waits for `questionReady` before the lie timer runs.
    if (message.endsAt === null) {
      resetTimerIdle(true, fibLieTimer);
    } else {
      startCountdown(message.endsAt, durationEstimateMs(message.endsAt), fibLieTimer);
    }
  }

  function handleVote(message: VoteMessage): void {
    stopScoreboardCountdown();
    fibVote = message;
    fibLie = null;
    fibReveal = null;
    showScreen('vote');
    fibVoteCounter.textContent = `Klausimas ${message.index + 1} iš ${message.total}`;
    fibVotePrompt.textContent = message.prompt;
    fibVoteSlot.render(message.imageUrl, message.imageAlt ?? message.prompt);
    fibVoteScreen.classList.toggle('has-image', message.imageUrl !== undefined);
    fibVoteOptions.className = voteGridClass(message.options.length);
    fibVoteOptions.replaceChildren(
      ...message.options.map((option, index) => createTile(option, index, 'neutral')),
    );
    startCountdown(message.endsAt, durationEstimateMs(message.endsAt), fibVoteTimer);
  }

  function handleFibReveal(message: FibRevealMessage): void {
    stopCountdown();
    fibReveal = message;
    fibLie = null;
    fibVote = null;
    showScreen('fibreveal');
    fibRevealPrompt.textContent = message.prompt;
    fibRevealSlot.render(message.imageUrl, message.imageAlt ?? message.prompt);
    fibRevealScreen.classList.toggle('has-image', message.imageUrl !== undefined);
    renderFibReveal();
    startFibRevealCountdown();
  }

  function handleScoreboard(message: ScoreboardMessage): void {
    stopCountdown();
    scoreboard = message;
    if (isFinalScoreboard(message, currentPhase)) {
      showScreen('finished');
      renderFinished();
      // B006/B017: the final scoreboard carries the real standings and no countdown. It
      // may arrive before the finished room frame (live run) or before the room frame on
      // a reconnect, so the podium cue fires here once, from this frame.
      fanfare();
      particles.burst('podium');
      return;
    }
    showScreen('scoreboard');
    renderScoreboard();
    startScoreboardCountdown();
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
    if (reveal === null) return;
    renderPointList(revealPoints, reveal.points);
  }

  function renderPointList(target: HTMLUListElement, points: Record<string, number>): void {
    target.replaceChildren();
    if (room === null) return;
    const byId = new Map(room.players.map((player) => [player.playerId, player]));
    const rows = Object.entries(points)
      .map(([playerId, gained]) => ({ points: gained, player: byId.get(playerId) }))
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
      target.append(item);
    }
  }

  function renderFibReveal(): void {
    fibRevealOptions.replaceChildren();
    const current = fibReveal;
    if (current === null) return;
    // B048: a 15-player reveal carries up to 16 options; a long list goes dense.
    fibRevealOptions.className = fibRevealListClass(current.options.length);
    for (const option of current.options) {
      const item = document.createElement('li');
      item.className = option.isTruth ? 'fib-option is-truth' : 'fib-option';

      const text = document.createElement('span');
      text.className = 'fib-option-text';
      // Lie texts are player input; always text nodes, never HTML.
      text.textContent = option.text;
      item.append(text);

      if (option.isTruth) {
        const tag = document.createElement('span');
        tag.className = 'fib-truth-tag';
        tag.textContent = 'Teisingas atsakymas';
        item.append(tag);
      } else if (option.authorNickname !== null) {
        const author = document.createElement('span');
        author.className = 'fib-option-author';
        author.textContent = `— ${option.authorNickname}`;
        item.append(author);
      }

      const votes = document.createElement('span');
      votes.className = 'fib-option-votes';
      votes.textContent = String(option.votes);
      item.append(votes);
      fibRevealOptions.append(item);
    }
    renderFibRevealPoints();
  }

  function renderFibRevealPoints(): void {
    if (fibReveal === null) return;
    renderPointList(fibRevealPoints, fibReveal.points);
  }

  function renderScoreboard(): void {
    stopScoreCount();
    scoreboardList.replaceChildren();
    const current = scoreboard;
    if (current === null) return;
    const byId = new Map((room?.players ?? []).map((player) => [player.playerId, player]));
    const ranks = rankMap(current.standings);
    const counted: Array<{ element: HTMLElement; from: number; to: number }> = [];
    for (const entry of current.standings.slice(0, SCOREBOARD_TOP_COUNT)) {
      const item = document.createElement('li');
      item.className = 'scoreboard-row';

      const rank = document.createElement('span');
      rank.className = 'scoreboard-rank';
      rank.textContent = String(ranks.get(entry.playerId) ?? 1);

      const score = document.createElement('span');
      score.className = 'standings-score';
      // S10: start from the score shown last time and count up to the new one.
      const from = shownScores.get(entry.playerId) ?? 0;
      score.textContent = String(from);
      counted.push({ element: score, from, to: entry.score });

      const arrow = document.createElement('span');
      const direction =
        entry.deltaRank > 0 ? 'up' : entry.deltaRank < 0 ? 'down' : 'flat';
      arrow.className = `scoreboard-arrow arrow-${direction}`;
      arrow.textContent = entry.deltaRank > 0 ? '▲' : entry.deltaRank < 0 ? '▼' : '–';
      arrow.setAttribute('aria-hidden', 'true');

      item.append(rank, createNumberBadge(entry.number));
      const player = byId.get(entry.playerId);
      if (player !== undefined) item.append(createAvatar(player.shape, player.color, 48));
      item.append(createPlayerName(entry.nickname), score, arrow);
      scoreboardList.append(item);
    }
    // The shown value is the target from here on, so a redraw of the same frame is still.
    for (const entry of current.standings) shownScores.set(entry.playerId, entry.score);
    startScoreCount(counted);
  }

  /** Counts every changed score up to its new value over about 400 ms (S10). */
  function startScoreCount(rows: Array<{ element: HTMLElement; from: number; to: number }>): void {
    const moving = rows.filter((row) => row.from !== row.to);
    if (moving.length === 0) return;
    if (prefersReducedMotion()) {
      for (const row of moving) row.element.textContent = String(row.to);
      return;
    }
    const start = performance.now();
    let lastTick = 0;
    const paint = (now: number): void => {
      const elapsed = now - start;
      const fraction = Math.min(1, elapsed / SCORE_COUNT_MS);
      const eased = 1 - (1 - fraction) * (1 - fraction);
      for (const row of moving) {
        row.element.textContent = String(Math.round(row.from + (row.to - row.from) * eased));
      }
      if (elapsed - lastTick >= POINT_TICK_GAP_MS) {
        lastTick = elapsed;
        pointTick();
      }
      scoreCountFrame = fraction < 1 ? window.requestAnimationFrame(paint) : 0;
    };
    scoreCountFrame = window.requestAnimationFrame(paint);
  }

  function stopScoreCount(): void {
    if (scoreCountFrame !== 0) window.cancelAnimationFrame(scoreCountFrame);
    scoreCountFrame = 0;
  }

  function renderFinished(): void {
    podium.replaceChildren();
    fullStandings.replaceChildren();
    const current = scoreboard;
    if (current === null) {
      winnerName.textContent = '';
      return;
    }
    const byId = new Map((room?.players ?? []).map((player) => [player.playerId, player]));
    const ranks = rankMap(current.standings);
    const winners = current.standings.filter((entry) => ranks.get(entry.playerId) === 1);
    winnerName.textContent = winners.map((entry) => entry.nickname).join(', ');

    // Podium: 2nd on the left, 1st raised in the middle, 3rd on the right; tied
    // players share a place side by side.
    for (const place of [2, 1, 3] as const) {
      const column = document.createElement('div');
      column.className = `podium-place podium-place-${place}`;
      for (const entry of current.standings) {
        if (ranks.get(entry.playerId) !== place) continue;
        column.append(createPodiumCard(entry, byId.get(entry.playerId)));
      }
      podium.append(column);
    }

    // More than 7 rows reads better in two columns.
    fullStandings.className =
      current.standings.length > 7 ? 'standings-list standings-columns' : 'standings-list';
    for (const entry of current.standings) {
      const item = document.createElement('li');
      item.className = 'standings-row';

      const rank = document.createElement('span');
      rank.className = 'standings-rank';
      rank.textContent = String(ranks.get(entry.playerId) ?? 1);

      const score = document.createElement('span');
      score.className = 'standings-score';
      score.textContent = String(entry.score);

      item.append(rank, createNumberBadge(entry.number));
      const player = byId.get(entry.playerId);
      if (player !== undefined) item.append(createAvatar(player.shape, player.color, 40));
      item.append(createPlayerName(entry.nickname), score);
      fullStandings.append(item);
    }
  }

  /** B045: `endsAt` is a server-clock deadline, compared with the TV's `Date.now()` as the
   * scoreboard countdown does; the TV and the server clocks are assumed to be in sync. */
  function startCountdown(endsAt: number, durationMs: number, target: TimerBox = timer): void {
    stopCountdown();
    runCountdown(target, endsAt, durationMs, true);
  }

  /**
   * S26: display-only bar for the fibreveal phase, which carries no `endsAt` in its frame.
   * It reads the server's own `FIBREVEAL_DURATION_MS` from the shared protocol module, so
   * the bar cannot drift from the server default; the server still ends the phase.
   */
  function startFibRevealCountdown(): void {
    stopCountdown();
    runCountdown(
      fibRevealTimer,
      Date.now() + FIBREVEAL_DURATION_MS,
      FIBREVEAL_DURATION_MS,
      false,
    );
  }

  /** Paints one horizontal timer bar from a deadline; `cues` adds the S08 tick sounds. */
  function runCountdown(
    target: TimerBox,
    endsAt: number,
    durationMs: number,
    cues: boolean,
  ): void {
    // One cue per displayed second, read from the same `endsAt` as the bar.
    let lastCueSecond = Number.POSITIVE_INFINITY;
    const paint = (): void => {
      const remaining = Math.max(0, endsAt - Date.now());
      const fraction = Math.min(1, remaining / durationMs);
      target.progress.style.width = `${fraction * 100}%`;
      target.value.textContent = String(Math.ceil(remaining / 1000));

      const level = timerLevelFor(remaining, durationMs);
      if (target.box.dataset.level !== level) target.box.dataset.level = level;
      target.box.classList.toggle('timer-pulse', remaining > 0 && remaining <= PULSE_AT_MS);

      if (cues) {
        const cue = cueFor(remaining, durationMs);
        const second = Math.ceil(remaining / 1000);
        if (cue !== null && second !== lastCueSecond) {
          // S10: the last second gets a longer beep and the bar throws sparks.
          playCue(cue === 'tick' && second === 1 ? 'finalbeep' : cue);
          if (second <= 3) burstSparks(target.box);
        }
        lastCueSecond = second;
      }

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

  /** A small spark burst on the timer bar; skipped while the bar is not on screen. */
  function burstSparks(box: HTMLElement): void {
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    particles.burst('sparks', {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
  }

  /**
   * Display-only countdown of the scoreboard; the server owns the real timer (B004).
   * B045: `endsAt` is a server-clock deadline compared with the TV's own `Date.now()`, and
   * the frames carry no server `now`, so the TV assumes both clocks are in sync. A TV on a
   * skewed clock shows a wrong remainder; the server still decides every deadline.
   */
  function startScoreboardCountdown(): void {
    stopScoreboardCountdown();
    const current = scoreboard;
    if (current === null) return;
    const paint = (): void => {
      const remaining = scoreboardRemainingMs(current, Date.now());
      scoreboardCountdownValue.textContent = String(Math.ceil(remaining / 1000));
      if (remaining > 0) {
        scoreboardFrame = window.requestAnimationFrame(paint);
      } else {
        scoreboardFrame = 0;
      }
    };
    paint();
  }

  function stopScoreboardCountdown(): void {
    if (scoreboardFrame !== 0) window.cancelAnimationFrame(scoreboardFrame);
    scoreboardFrame = 0;
  }

  function handleLobbyOptions(message: LobbyOptionsMessage): void {
    const selection: LobbySelection = {
      mode: message.mode,
      durationMs: message.durationMs,
      difficulty: message.difficulty,
      questionCount: message.questionCount,
      categories: [...message.categories],
    };
    lobbySelection = selection;
    renderLobbySelection(selection);
  }

  function handleMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'room':
        // Only the TV's room frame lacks `youAreCohost` and carries the pack catalog.
        if (!('youAreCohost' in message)) applyRoom(message);
        return;
      case 'lobbyOptions':
        // S31: the room's lobby selection; the TV and the co-host phone receive it only.
        handleLobbyOptions(message);
        return;
      case 'question':
        handleQuestion(message);
        return;
      case 'questionReady':
        handleQuestionReady(message);
        return;
      case 'progress':
        handleProgress(message);
        return;
      case 'reveal':
        // Only the TV's reveal carries the correct index.
        if ('correctIndex' in message) handleReveal(message);
        return;
      case 'lie':
        handleLie(message);
        return;
      case 'vote':
        handleVote(message);
        return;
      case 'fibreveal':
        // Only the TV's fibbage reveal carries the option list; phones get `truthText`.
        if ('options' in message) handleFibReveal(message);
        return;
      case 'scoreboard':
        handleScoreboard(message);
        return;
      case 'error':
        if (message.code === 'no_questions') {
          lobbyError.textContent = 'Pasirinktose kategorijose nėra klausimų';
          lobbyError.hidden = false;
        } else {
          console.warn('TV error', message.code);
        }
        return;
      default:
        return;
    }
  }

  function updateFullscreenLabel(): void {
    fullscreenButton.textContent =
      document.fullscreenElement === null ? 'Visas ekranas' : 'Išeiti iš viso ekrano';
  }

  async function toggleFullscreen(): Promise<void> {
    if (!document.fullscreenEnabled) return;
    try {
      if (document.fullscreenElement === null) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (error) {
      console.warn('Fullscreen toggle failed', error);
    }
  }

  fullscreenButton.addEventListener('click', () => {
    void toggleFullscreen();
  });

  document.addEventListener('fullscreenchange', updateFullscreenLabel);

  document.addEventListener('keydown', (event) => {
    // B014: no-op when fullscreen is unavailable and never toggle on key repeat.
    if (!document.fullscreenEnabled) return;
    if (event.key !== 'f' && event.key !== 'F') return;
    if (event.repeat) return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
    ) {
      return;
    }
    event.preventDefault();
    void toggleFullscreen();
  });

  function updateSoundButton(): void {
    const muted = isMuted();
    soundButton.textContent = muted ? 'Garsas išjungtas' : 'Garsas įjungtas';
    soundButton.setAttribute('aria-pressed', String(!muted));
  }

  soundButton.addEventListener('click', () => {
    setMuted(!isMuted());
    updateSoundButton();
    // The mute click is a user gesture, so it may unlock audio as well.
    unlock();
  });

  updateSoundButton();
  updateFullscreenLabel();

  startButton.addEventListener('click', () => {
    // The first host gesture creates and resumes the shared AudioContext (S08).
    unlock();
    lobbyError.hidden = true;
    const selection = currentSelection();
    socket?.send({
      type: 'startGame',
      mode: selection.mode,
      durationMs: selection.durationMs,
      difficulty: selection.difficulty,
      questionCount: selection.questionCount,
      categories: selection.categories,
    });
  });

  playAgainButton.addEventListener('click', () => {
    socket?.send({ type: 'playAgain' });
  });

  stopButton.addEventListener('click', () => {
    // Stops the running game on the server; the lobby room frame repaints this TV (S32).
    socket?.send({ type: 'stopGame' });
  });

  restartButton.addEventListener('click', () => {
    // S33/D051: ask first; the confirmation replaces the button until answered.
    restartConfirming = true;
    renderRestartConfirm();
  });

  restartConfirmNo.addEventListener('click', () => {
    restartConfirming = false;
    renderRestartConfirm();
  });

  restartConfirmYes.addEventListener('click', () => {
    restartConfirming = false;
    renderRestartConfirm();
    // The server clears every room and re-executes itself; the socket drops and
    // connect() brings this TV back to a fresh room on the restarted server.
    socket?.send({ type: 'restartServer' });
  });

  function connect(): void {
    socket = openLobbySocket({
      onOpen: () => socket?.send({ type: 'host' }),
      onMessage: handleMessage,
      onClose: () => {
        socket = null;
        stopCountdown();
        stopScoreboardCountdown();
        if (restartConfirming) {
          restartConfirming = false;
          renderRestartConfirm();
        }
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
  // Initial paint before the first `lobbyOptions` frame: the shared defaults.
  renderLobbySelection({ ...DEFAULT_LOBBY_OPTIONS, categories: [] });
  // S10 review must-fix 1: this first call is not a screen change and returns before
  // the effects block, so start the lobby ambient shapes here. They still stop on any
  // screen change because showScreen calls particles.clear().
  particles.startAmbient();
  connect();
}

/**
 * S13/B040: an image question opens with `endsAt: null` and waits for `questionReady`;
 * its round-start cue belongs to that frame, not to the question screen opening.
 */
export function questionAwaitsReady(question: QuestionMessage | null): boolean {
  return question !== null && question.imageUrl !== undefined && question.endsAt === null;
}

/**
 * S20: an image fibbage question opens its lie phase with `endsAt: null` and waits for
 * `questionReady`; its round-start cue belongs to that frame too.
 */
export function lieAwaitsReady(lie: LieMessage | null): boolean {
  return lie !== null && lie.imageUrl !== undefined && lie.endsAt === null;
}

/**
 * B013: the TV vote grid switches to 3 columns for 5-9 options and 4 columns for 10+,
 * so a 15-player vote (up to 16 options with the truth) stays on one screen.
 */
export function voteGridClass(optionCount: number): string {
  const base = 'answer-grid tv-answers vote-grid';
  if (optionCount > 9) return `${base} vote-grid-4`;
  if (optionCount > 4) return `${base} vote-grid-3`;
  return base;
}

/**
 * B048: the TV fibbage reveal list switches to two dense columns from 8 options up, so a
 * 15-player reveal (16 options) stays on a 1080p screen instead of overflowing it.
 */
export function fibRevealListClass(optionCount: number): string {
  return optionCount >= 8 ? 'fib-options fib-options-dense' : 'fib-options';
}

/**
 * B004: the time left on the scoreboard from the frame's server `endsAt`, so a TV that
 * reconnects mid-scoreboard shows the real remainder instead of a fresh 6 s countdown.
 * Zero at `finished`, where there is no countdown. The comparison assumes the TV and the
 * server clocks agree (B045).
 */
export function scoreboardRemainingMs(message: ScoreboardMessage, now: number): number {
  if (message.endsAt === null) return 0;
  return Math.max(0, message.endsAt - now);
}

/**
 * B006, B017: the final scoreboard frame may land before or after the `finished` room
 * frame (a live run, or a TV reconnecting at `finished`). It is the one with no countdown.
 */
export function isFinalScoreboard(message: ScoreboardMessage, phase: GamePhase): boolean {
  return phase === 'finished' || message.endsAt === null;
}

/**
 * Loads `url` into `img` and resolves `true` once the picture is loaded, decoded and about
 * to paint (two animation frames later), or `false` when it could not be loaded (S13).
 * `decode()` is used where available; `onload` covers a browser without it.
 */
function waitForPaintedImage(img: HTMLImageElement, url: string): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      img.onload = null;
      img.onerror = null;
      resolve(ok);
    };
    const afterPaint = (): void => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => finish(true));
      });
    };
    const onLoad = (): void => {
      if (typeof img.decode !== 'function') {
        afterPaint();
        return;
      }
      img.decode().then(afterPaint, () => {
        if (img.naturalWidth > 0) afterPaint();
        else finish(false);
      });
    };
    img.onload = onLoad;
    img.onerror = () => finish(false);
    img.src = url;
  });
}

/**
 * The round length of the question at `endsAt`. The frame carries no duration field, so
 * the time left when the frame lands, rounded to the nearest second, stands in for it.
 * Fresh questions give the host's choice; a TV that reloaded mid-question scales its bar
 * to the time it still saw.
 */
function durationEstimateMs(endsAt: number): number {
  return Math.max(1000, Math.round((endsAt - Date.now()) / 1000) * 1000);
}

/** Plays one named cue; a missing or muted AudioContext makes it silent. */
function playCue(cue: CueName): void {
  switch (cue) {
    case 'warning':
      warning();
      return;
    case 'tick':
      tick();
      return;
    case 'finalbeep':
      finalBeep();
      return;
    case 'success':
      success();
      return;
    case 'fail':
      fail();
      return;
    case 'fanfare':
      fanfare();
      return;
  }
}

/** Rank is 1 + the count of strictly higher scores, matching the server's standings. */
function rankMap(standings: StandingEntry[]): Map<string, number> {
  const ranks = new Map<string, number>();
  for (const entry of standings) {
    let higher = 0;
    for (const other of standings) {
      if (other.score > entry.score) higher += 1;
    }
    ranks.set(entry.playerId, 1 + higher);
  }
  return ranks;
}

function createPodiumCard(entry: StandingEntry, player: PlayerView | undefined): HTMLDivElement {
  const card = document.createElement('div');
  card.className = 'podium-card';
  card.append(createNumberBadge(entry.number));
  if (player !== undefined) card.append(createAvatar(player.shape, player.color, 64));
  const score = document.createElement('span');
  score.className = 'podium-score';
  score.textContent = String(entry.score);
  card.append(createPlayerName(entry.nickname), score);
  return card;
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

/** S26/D048 (B073): the shared horizontal timer bar used by every timed TV screen. */
function createTimer(): {
  box: HTMLDivElement;
  progress: HTMLDivElement;
  value: HTMLSpanElement;
} {
  const box = document.createElement('div');
  box.className = 'timer';
  box.dataset.timer = '';

  const track = document.createElement('div');
  track.className = 'timer-track';
  track.setAttribute('aria-hidden', 'true');

  const progress = document.createElement('div');
  progress.className = 'timer-progress';
  track.append(progress);

  const value = document.createElement('span');
  value.className = 'timer-value';
  value.textContent = '0';

  box.append(track, value);
  return { box, progress, value };
}

function createPlayerName(nickname: string): HTMLSpanElement {
  const name = document.createElement('span');
  name.className = 'player-name';
  name.dataset.playerName = '';
  // Always text, never HTML: nicknames are user input.
  name.textContent = nickname;
  return name;
}

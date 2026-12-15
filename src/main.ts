import { CozyAudio } from './audio';
import {
  generateDailyChallenge,
  generateLevel,
  generateMysteryThemeLevel,
  getLevelConfig,
  isForwardDirection,
} from './generator';
import { describeAllowedDirections, GridView, PASTEL_PILL_COLORS } from './gridView';
import { FireflyFX, SparkleFX } from './particles';
import {
  DEFAULT_SAVE,
  getLocalDateKey,
  loadSaveData,
  persistSaveData,
  registerAutoSave,
  setHasCompletedTutorialFlag,
  setupAdMobHooks,
  syncDailyProgress,
  triggerHaptic,
} from './platform';
import {
  PUZZLE_BACKGROUNDS,
  type BackdropSceneId,
  type PuzzleBackgroundInfo,
  pickPuzzleBackgroundForKey,
  pickPuzzleBackgroundForLevel,
  preloadPuzzleBackgrounds,
} from './themeBackdrops';
import { getThemeCount, getThemeForLevel } from './themes';
import type { GeneratedLevel, GridCoord, PlacedWord, SaveData, ScreenMode } from './types';

const MAX_HINTS_PER_LEVEL = 3;
const MAX_ZAP_DECOYS_PER_LEVEL = 2;
const HINT_COIN_COST = 20;
const ZAP_GEM_COST = 10;
const WORD_FIND_COIN_BONUS = 2;
const AD_REWARD_COINS = 50;
const AD_REWARD_GEMS = 15;
const DAILY_GOAL_LEVELS = 5;
const DAILY_CHALLENGE_UNLOCK_LEVEL = 10;
const DAILY_CHALLENGE_COINS = 60;
const DAILY_CHALLENGE_GEMS = 15;
const LOADING_DURATION_MS = 7000;

interface SpinWedge {
  kind: 'gems' | 'coins' | 'mystery_theme' | 'mystery_gift';
  label: string;
  short: string;
  color: string;
  text: string;
}

const SPIN_WEDGES: SpinWedge[] = [
  { kind: 'gems', label: '50 Red Gems', short: '50 💎', color: '#FF758F', text: '#FFFFFF' },
  { kind: 'coins', label: '50 Gold Coins', short: '50 🪙', color: '#FFD166', text: '#5D4310' },
  { kind: 'mystery_theme', label: 'Mystery Theme', short: 'Mystery ✨', color: '#89C4F4', text: '#184066' },
  { kind: 'mystery_gift', label: 'Mystery Gift', short: 'Gift 🎁', color: '#64B5F6', text: '#FFFFFF' },
  { kind: 'gems', label: '50 Red Gems', short: '50 💎', color: '#F06292', text: '#FFFFFF' },
  { kind: 'coins', label: '50 Gold Coins', short: '50 🪙', color: '#FFB74D', text: '#5D4310' },
  { kind: 'mystery_theme', label: 'Mystery Theme', short: 'Mystery ✨', color: '#A8D8EA', text: '#184066' },
  { kind: 'mystery_gift', label: 'Mystery Gift', short: 'Gift 🎁', color: '#4A90E2', text: '#FFFFFF' },
];

const TIER_RANGES = [
  { start: 1, end: 20, title: 'Levels 1–20 • 6×6 Grid', desc: '6×6 grid • 4–6 words • Relaxing start' },
  { start: 21, end: 200, title: 'Levels 21–200 • 8×8 Grid', desc: '8×8 grid • 6–9 words • Grammar, Monuments & Nations' },
  { start: 201, end: 500, title: 'Levels 201–500 • 10×10 Grid', desc: '10×10 grid • 9–11 words • Dense diagonals & decoys' },
  { start: 501, end: 1000, title: 'Levels 501–1,000 • 12×12 Grid', desc: '12×12 grid • 11–14 words • Master riddles & traps' },
];

const MAP_TOTAL_LEVELS = 1000;
const MAP_COLS = 5;
const MAP_TOTAL_ROWS = MAP_TOTAL_LEVELS / MAP_COLS;
const MAP_COORD_W = 360;
const MAP_COL_X = [46, 113, 180, 247, 314] as const;
const MAP_COL_STEP = 67;
const MAP_TOP_PAD = 48;
const MAP_BOTTOM_PAD = 64;
const MAP_ROW_STEP = 88;
const MAP_UTURN_CTRL_OFFSET = 38;
const MAP_DASH_PERIOD = 10; // 4.5 dash + 5.5 gap
const MAP_UTURN_ARC_LEN = (() => {
  // Exact polyline length of cubic Bezier (0,0) -> (38,0), (38,88), (0,88)
  const steps = 64;
  let len = 0;
  let px = 0;
  let py = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x = 3 * u * u * t * MAP_UTURN_CTRL_OFFSET + 3 * u * t * t * MAP_UTURN_CTRL_OFFSET;
    const y = (3 * u * t * t + t * t * t) * MAP_ROW_STEP;
    len += Math.hypot(x - px, y - py);
    px = x;
    py = y;
  }
  return len;
})();

interface ChapterCompletionMeta {
  chapterNum: number;
  endLevel: number;
  nextLevel: number | null;
  ribbon: string;
  message: string;
  unlockNote: string;
  bonusCoins: number;
  bonusGems: number;
  nextLabel: string;
}

const CHAPTER_COMPLETIONS: Record<number, ChapterCompletionMeta> = {
  20: {
    chapterNum: 1,
    endLevel: 20,
    nextLevel: 21,
    ribbon: 'CHAPTER 1 MASTERED',
    message: 'Congratulations! You have completed Chapter 1!',
    unlockNote: 'Chapter 2 (8×8 Grid) is now unlocked!',
    bonusCoins: 50,
    bonusGems: 10,
    nextLabel: 'NEXT: CHAPTER 2 →',
  },
  200: {
    chapterNum: 2,
    endLevel: 200,
    nextLevel: 201,
    ribbon: 'CHAPTER 2 MASTERED',
    message: 'Congratulations! You have completed Chapter 2!',
    unlockNote: 'Chapter 3 (10×10 Grid) is now unlocked!',
    bonusCoins: 100,
    bonusGems: 20,
    nextLabel: 'NEXT: CHAPTER 3 →',
  },
  500: {
    chapterNum: 3,
    endLevel: 500,
    nextLevel: 501,
    ribbon: 'CHAPTER 3 MASTERED',
    message: 'Congratulations! You have completed Chapter 3!',
    unlockNote: 'Chapter 4 (12×12 Grid) is now unlocked!',
    bonusCoins: 200,
    bonusGems: 40,
    nextLabel: 'NEXT: CHAPTER 4 →',
  },
  1000: {
    chapterNum: 4,
    endLevel: 1000,
    nextLevel: null,
    ribbon: 'CHAPTER 4 MASTERED',
    message: 'Congratulations! You have mastered all 4 chapters and 1,000 levels!',
    unlockNote: 'You conquered the entire journey! Replay any level anytime.',
    bonusCoins: 500,
    bonusGems: 100,
    nextLabel: 'CONTINUE →',
  },
};

class WordSpinApp {
  private save: SaveData = structuredClone(DEFAULT_SAVE);
  private audio = new CozyAudio();
  private fx!: SparkleFX;
  private fireflies: FireflyFX | null = null;
  private gridView!: GridView;

  private screen: ScreenMode = 'loading';
  private paused = false;

  // Startup loading screen runtime state
  private loadingElapsedMs = 0;
  private loadingRaf = 0;
  private loadingLastTs = 0;
  private loadingFinished = false;
  private loadingSaveHydrated = false;
  private loadingFadeTimer = 0;
  private loadingLastRenderedPct = -1;

  // Active level runtime state
  private levelData: GeneratedLevel | null = null;
  private currentRoundOffset = 0;
  private activeLayer: 1 | 2 = 1;
  private visibleClueIds: number[] = [];
  private focusedClueId: number | null = null;
  private extraClueUnlocked = false;
  private zappedCells = new Set<string>();
  private zapUsesThisLevel = 0;
  private spotlightCells = new Set<string>();
  private poppedCells = new Set<string>();
  private elapsedSec = 0;
  private timerHandle = 0;
  private hintsUsedThisLevel = 0;
  private doubledCoinsThisLevel = false;
  private activePowerupKind: 'hint' | 'zap' | null = null;
  private selectedMapTier = 0;
  private toastTimer = 0;
  private bearCheerTimer = 0;
  private homeBearTimer = 0;
  private hasNavigated = false;
  private adInterval = 0;
  private adActive = false;
  private pendingInterstitialTimer = 0;
  private pendingCollapseTimers = new Set<number>();
  private prevCoins = DEFAULT_SAVE.coins;
  private prevGems = DEFAULT_SAVE.gems;
  private isDailyChallengeMode = false;
  private isMysteryThemeMode = false;
  private isSpinning = false;
  private wheelRotationDeg = 0;
  private spinTimer = 0;
  private spinTickInterval = 0;
  private giftRevealLocked = false;
  private giftBurstTimer = 0;
  private giftUnpickedTimer = 0;
  private activeBackdropScene: BackdropSceneId = 'beach';
  private activePuzzleBackground: PuzzleBackgroundInfo = PUZZLE_BACKGROUNDS[0];
  private tutorialStep = 0;
  private tutorialLaunchedFromFirstStart = false;
  private playableTutorialActive = false;
  private playableTutorialIsFirstLaunch = false;
  private playableTutorialSavedResumeLevel: number | null = null;
  private playableTutorialPreferredWordId: number | null = null;
  private playableTutorialHadIntersect = false;
  private ftueHudLocked = false;
  private returnHomeAfterComplete = false;
  private pendingCongratsOnNext: (() => void) | null = null;
  private congratsFireworkTimer = 0;
  private giftCongratsTimer = 0;
  private tutorialHandResumeTimer = 0;
  private tutorialHandRaf = 0;
  private tutorialHandLastTs = 0;
  private tutorialHandCycleTime = 0;
  private tutorialHandPaused = false;
  private tutorialHandLastSweptCount = -1;
  private tutorialHandTargetCoords: GridCoord[] | null = null;
  private tutorialHandPoints: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    tileSize: number;
    boardW: number;
    boardH: number;
  } | null = null;
  private gridBoardResizeObserver: ResizeObserver | null = null;
  private previousScreenBeforeOverlay: ScreenMode = 'title';
  private numberAnimRafs = new WeakMap<HTMLElement, number>();

  // DOM Elements
  private phoneFrame = document.getElementById('phone-frame')!;
  private screenLoading = document.getElementById('screen-loading')!;
  private loadingStatusText = document.getElementById('loading-status-text')!;
  private loadingBarFill = document.getElementById('loading-bar-fill')!;
  private loadingProgressBar = document.getElementById('loading-progressbar')!;
  private screenHome = document.getElementById('screen-home')!;
  private screenMap = document.getElementById('screen-map')!;
  private screenGame = document.getElementById('screen-game')!;
  private screenShop = document.getElementById('screen-shop')!;
  private screenGiftRoom = document.getElementById('screen-gift-room')!;
  private globalThemeBackdrop = document.getElementById('global-theme-backdrop');
  private puzzleBgImg = document.getElementById('puzzle-bg-img') as HTMLImageElement | null;
  private mapThemeStrip = document.getElementById('map-theme-strip');
  private themePickerActiveName = document.getElementById('theme-picker-active-name');
  private homeThemeIcon = document.getElementById('home-theme-icon');
  private homeThemeName = document.getElementById('home-theme-name');

  private btnDailyChallenge = document.getElementById('btn-daily-challenge') as HTMLButtonElement | null;
  private btnActivitiesDaily = document.getElementById('btn-activities-daily') as HTMLButtonElement | null;
  private btnHomeMysteryTheme = document.getElementById('btn-home-mystery-theme') as HTMLButtonElement | null;
  private btnActivitiesMysteryTheme = document.getElementById('btn-activities-mystery-theme') as HTMLButtonElement | null;
  private homeMysterySub = document.getElementById('home-mystery-sub');
  private activitiesMysterySub = document.getElementById('activities-mystery-sub');
  private dailyChallengeDot = document.getElementById('daily-challenge-dot');
  private activitiesDailyDot = document.getElementById('activities-daily-dot');
  private activitiesNavDot = document.getElementById('activities-nav-dot');
  private dailyChallengeIco = document.getElementById('daily-challenge-ico');
  private dailyChallengeSub = document.getElementById('daily-challenge-sub');

  private btnSpinWheel = document.getElementById('btn-spin-wheel') as HTMLButtonElement | null;
  private spinWheelDot = document.getElementById('spin-wheel-dot');
  private spinWheelSub = document.getElementById('spin-wheel-sub');

  private btnMysteryGift = document.getElementById('btn-mystery-gift') as HTMLButtonElement | null;
  private mysteryGiftDot = document.getElementById('mystery-gift-dot');
  private mysteryGiftSub = document.getElementById('mystery-gift-sub');

  private modalActivities = document.getElementById('modal-activities')!;
  private modalStats = document.getElementById('modal-stats')!;
  private statLevelsUnlocked = document.getElementById('stat-levels-unlocked')!;
  private statTotalStars = document.getElementById('stat-total-stars')!;
  private statDailyStreak = document.getElementById('stat-daily-streak')!;
  private statWordsFound = document.getElementById('stat-words-found')!;
  private statThemesExplored = document.getElementById('stat-themes-explored')!;
  private statCurrentChapter = document.getElementById('stat-current-chapter')!;

  private homeCoins = document.getElementById('home-coins');
  private homeGems = document.getElementById('home-gems');
  private mapCoins = document.getElementById('map-coins');
  private mapGems = document.getElementById('map-gems');
  private gameCoins = document.getElementById('game-coins')!;
  private gameGems = document.getElementById('game-gems')!;
  private btnPlayLabel = document.getElementById('btn-play-label')!;
  private btnDailyStreak = document.getElementById('btn-daily-streak')!;
  private homeStreakLabel = document.getElementById('home-streak-label')!;
  private homeDailyLabel = document.getElementById('home-daily-label')!;
  private homeDailyTag = document.getElementById('home-daily-tag')!;
  private mCurrentLbl = document.getElementById('m-current-lbl');
  private mNode100 = document.getElementById('m-node-100');
  private mNode1000 = document.getElementById('m-node-1000');
  private btnRemoveAds = document.getElementById('btn-remove-ads')!;
  private removeAdsLabel = document.getElementById('remove-ads-label')!;
  private homeEmblemBtn = document.getElementById('home-emblem-btn');
  private homeMascotHalo = document.getElementById('home-mascot-halo');
  private homeBearImg = document.getElementById('home-bear-img') as HTMLImageElement | null;

  private mapProgressSub = document.getElementById('map-progress-sub')!;
  private mapProgressFill = document.getElementById('map-progress-fill');
  private mapGridScroll = document.getElementById('map-grid-scroll')!;
  private mapLevelGrid = document.getElementById('map-level-grid')!;
  private tierBannerName = document.getElementById('tier-banner-name')!;
  private tierBannerDesc = document.getElementById('tier-banner-desc')!;
  private mapSvgEl: SVGSVGElement | null = null;
  private mapNodesLayer: HTMLDivElement | null = null;
  private mapRenderedRowStart = -1;
  private mapRenderedRowEnd = -1;
  private mapBoardScale = 1;
  private mapScrollRaf = 0;

  private gameBearImg = document.getElementById('game-bear-img') as HTMLImageElement | null;
  private partyBearImg = document.getElementById('party-bear-img') as HTMLImageElement | null;
  private gameLevelBadge = document.getElementById('game-level-badge')!;
  private gameThemeTitle = document.getElementById('game-theme-title')!;
  private gameGridTag = document.getElementById('game-grid-tag')!;
  private gameWordsCounter = document.getElementById('game-words-counter')!;
  private clueListEl = document.getElementById('clue-list')!;
  private layerBadgeEl = document.getElementById('layer-badge')!;
  private topHintBadge = document.getElementById('top-hint-badge');
  private btnHint = document.getElementById('btn-hint') as HTMLButtonElement;
  private bottomHintTag = document.getElementById('bottom-hint-tag')!;
  private btnZap = document.getElementById('btn-zap') as HTMLButtonElement;
  private zapAdTag = document.getElementById('zap-ad-tag')!;

  private toggleSound = document.getElementById('toggle-sound') as HTMLInputElement;
  private toggleHaptics = document.getElementById('toggle-haptics') as HTMLInputElement;
  private toggleDark = document.getElementById('toggle-dark') as HTMLInputElement;

  private modalSettings = document.getElementById('modal-settings')!;
  private modalInfo = document.getElementById('modal-info')!;
  private infoModalTitle = document.getElementById('info-modal-title')!;
  private infoModalBody = document.getElementById('info-modal-body')!;
  private modalComplete = document.getElementById('modal-complete')!;
  private completeTitle = document.getElementById('complete-title')!;
  private completeStars = document.getElementById('complete-stars')!;
  private completeCoinsText = document.getElementById('complete-coins-text')!;
  private completeDailyBar = document.getElementById('complete-daily-bar')!;
  private completeDailyText = document.getElementById('complete-daily-text')!;
  private completeStats = document.getElementById('complete-stats')!;
  private completeWordsRecap = document.getElementById('complete-words-recap')!;
  private btnDoubleCoins = document.getElementById('btn-double-coins') as HTMLButtonElement;
  private btnNextLevel = document.getElementById('btn-next-level') as HTMLButtonElement;

  private modalChapterComplete = document.getElementById('modal-chapter-complete')!;
  private chapterRibbonPill = document.getElementById('chapter-ribbon-pill');
  private chapterCompleteMsg = document.getElementById('chapter-complete-msg');
  private chapterRewardCoins = document.getElementById('chapter-reward-coins');
  private chapterRewardGems = document.getElementById('chapter-reward-gems');
  private chapterUnlockNote = document.getElementById('chapter-unlock-note');
  private btnChapterNext = document.getElementById('btn-chapter-next') as HTMLButtonElement;
  private btnChapterMenu = document.getElementById('btn-chapter-menu') as HTMLButtonElement | null;
  private pendingChapterMeta: ChapterCompletionMeta | null = null;

  private modalDaily = document.getElementById('modal-daily')!;
  private dailyModalStreak = document.getElementById('daily-modal-streak')!;
  private dailyModalCount = document.getElementById('daily-modal-count')!;
  private dailyStepsTrack = document.getElementById('daily-steps-track')!;
  private dailyRewardCoins = document.getElementById('daily-reward-coins')!;
  private dailyRewardGems = document.getElementById('daily-reward-gems')!;
  private btnClaimDaily = document.getElementById('btn-claim-daily') as HTMLButtonElement;

  private shopCoinsVal = document.getElementById('shop-coins-val')!;
  private shopGemsVal = document.getElementById('shop-gems-val')!;
  private shopBackBtn = document.getElementById('shop-back-btn') as HTMLButtonElement;
  private shopFreeHintsTag = document.getElementById('shop-free-hints-tag');

  private modalPowerup = document.getElementById('modal-powerup')!;
  private powerupModalTitle = document.getElementById('powerup-modal-title')!;
  private powerupModalDesc = document.getElementById('powerup-modal-desc')!;
  private powerupModalUses = document.getElementById('powerup-modal-uses')!;
  private btnPowerupFreeHint = document.getElementById('btn-powerup-free-hint') as HTMLButtonElement;
  private powerupFreeHintCount = document.getElementById('powerup-free-hint-count')!;
  private btnPowerupCurrency = document.getElementById('btn-powerup-currency') as HTMLButtonElement;
  private powerupCurrencyIcon = document.getElementById('powerup-currency-icon')!;
  private powerupCurrencyLabel = document.getElementById('powerup-currency-label')!;
  private btnPowerupAd = document.getElementById('btn-powerup-ad') as HTMLButtonElement;

  private modalSpin = document.getElementById('modal-spin')!;
  private spinStatusSub = document.getElementById('spin-status-sub')!;
  private spinWheelRotor = document.getElementById('spin-wheel-rotor')!;
  private spinWheelSvg = document.getElementById('spin-wheel-svg')!;
  private spinResultBanner = document.getElementById('spin-result-banner')!;
  private spinResultIco = document.getElementById('spin-result-ico')!;
  private spinResultTitle = document.getElementById('spin-result-title')!;
  private spinResultDesc = document.getElementById('spin-result-desc')!;
  private btnSpinNow = document.getElementById('btn-spin-now') as HTMLButtonElement;
  private btnSpinAd = document.getElementById('btn-spin-ad') as HTMLButtonElement;

  private giftRoomBackBtn = document.getElementById('gift-room-back-btn') as HTMLButtonElement;
  private giftRoomBadge = document.getElementById('gift-room-badge');
  private giftCoinsVal = document.getElementById('gift-coins-val')!;
  private giftGemsVal = document.getElementById('gift-gems-val')!;
  private giftBurstFlash = document.getElementById('gift-burst-flash')!;
  private giftModalSub = document.getElementById('gift-modal-sub')!;
  private giftBoxesRow = document.getElementById('gift-boxes-row')!;
  private giftRewardShowcase = document.getElementById('gift-reward-showcase')!;
  private giftRewardEmblem = document.getElementById('gift-reward-emblem')!;
  private giftResultTitle = document.getElementById('gift-result-title')!;
  private giftResultDesc = document.getElementById('gift-result-desc')!;
  private btnGiftCollect = document.getElementById('btn-gift-collect') as HTMLButtonElement;
  private giftRoomShopBar = document.getElementById('gift-room-shop-bar');

  private gridBoardEl = document.getElementById('grid-board')!;
  private playableTutorialBanner = document.getElementById('playable-tutorial-banner')!;
  private playableTutorialText = document.getElementById('playable-tutorial-text')!;
  private btnSkipPlayableTutorial = document.getElementById('btn-skip-playable-tutorial') as HTMLButtonElement;
  private tutorialHandOverlay = document.getElementById('tutorial-hand-overlay')!;
  private tutorialHandTrailSvg = document.getElementById('tutorial-hand-trail-svg') as unknown as SVGSVGElement;
  private tutorialHandPointer = document.getElementById('tutorial-hand-pointer')!;
  private tutorialHandRipple = document.getElementById('tutorial-hand-ripple')!;
  private tutorialHandTouchDot = document.getElementById('tutorial-hand-touch-dot')!;
  private modalFtueComplete = document.getElementById('modal-ftue-complete')!;
  private ftueCompleteStars = document.getElementById('ftue-complete-stars')!;
  private congratsSubtitleHeading = document.getElementById('congrats-subtitle-heading')!;
  private congratsRewardsPill = document.getElementById('congrats-rewards-pill')!;
  private congratsCoinChip = document.getElementById('ftue-coin-chip')!;
  private congratsGemChip = document.getElementById('ftue-gem-chip')!;
  private congratsRewardDivider = document.getElementById('ftue-reward-divider')!;
  private ftueRewardCoins = document.getElementById('ftue-reward-coins')!;
  private ftueRewardGems = document.getElementById('ftue-reward-gems')!;
  private congratsNote = document.getElementById('congrats-note')!;
  private btnFtueNext = document.getElementById('btn-ftue-next') as HTMLButtonElement;
  private congratsExtraActions = document.getElementById('congrats-extra-actions')!;
  private btnCongratsDouble = document.getElementById('btn-congrats-double') as HTMLButtonElement;
  private btnCongratsMenu = document.getElementById('btn-congrats-menu') as HTMLButtonElement;

  private modalAd = document.getElementById('modal-ad')!;
  private adTitle = document.getElementById('ad-title')!;
  private adDesc = document.getElementById('ad-desc')!;
  private adProgressFill = document.getElementById('ad-progress-fill')!;
  private btnAdClaim = document.getElementById('btn-ad-claim') as HTMLButtonElement;
  private modalTutorial = document.getElementById('modal-tutorial')!;
  private tutorialStepBadge = document.getElementById('tutorial-step-badge')!;
  private tutorialVisual = document.getElementById('tutorial-visual')!;
  private tutorialTitle = document.getElementById('tutorial-title')!;
  private tutorialDesc = document.getElementById('tutorial-desc')!;
  private tutorialChips = document.getElementById('tutorial-chips')!;
  private tutorialDots = document.getElementById('tutorial-dots')!;
  private btnTutorialPrev = document.getElementById('btn-tutorial-prev') as HTMLButtonElement;
  private btnTutorialNext = document.getElementById('btn-tutorial-next') as HTMLButtonElement;
  private btnTutorialSkip = document.getElementById('btn-tutorial-skip') as HTMLButtonElement;
  private toastEl = document.getElementById('cozy-toast')!;

  public async init(): Promise<void> {
    this.fx = new SparkleFX(document.getElementById('fx-canvas') as HTMLCanvasElement);
    const fireflyCanvas = document.getElementById('firefly-canvas') as HTMLCanvasElement | null;
    if (fireflyCanvas) {
      this.fireflies = new FireflyFX(fireflyCanvas);
    }
    this.gridView = new GridView(
      this.gridBoardEl,
      document.getElementById('grid-tiles')!,
      document.getElementById('grid-svg-layer') as unknown as SVGSVGElement,
      document.getElementById('drag-preview-pill')!,
      {
        canStartDrag: () =>
          this.screen === 'playing' && !this.adActive && !this.hasOpenModal(),
        onDragStart: () => {
          this.pausePlayableTutorialHand();
        },
        onDragCancel: () => {
          if (this.playableTutorialActive) {
            this.resumePlayableTutorialHand(450);
          }
        },
        onTouchStep: (stepIdx) => {
          this.audio.unlock();
          this.audio.playMarimbaStep(stepIdx);
          triggerHaptic(8, this.save.settings.hapticsEnabled);
        },
        onDragEnd: (coords, wordText) => this.handleWordAttempt(coords, wordText),
      },
    );

    setupAdMobHooks(
      () => this.save.adsRemoved,
      (kind, reason, onDone) => this.showSimulatedAd(kind, reason, onDone),
    );

    this.preloadBearSprites();
    this.renderSpinWheelSvg();
    this.bindUIEvents();
    this.registerWindowHandle();

    // Unlock Web Audio cosy BGM & marimba SFX cleanly on the very first user gesture
    const handleFirstGesture = () => {
      this.audio.unlock();
      this.syncWindowHandleState();
      window.removeEventListener('pointerdown', handleFirstGesture, true);
      window.removeEventListener('touchstart', handleFirstGesture, true);
      window.removeEventListener('keydown', handleFirstGesture, true);
    };
    window.addEventListener('pointerdown', handleFirstGesture, true);
    window.addEventListener('touchstart', handleFirstGesture, true);
    window.addEventListener('keydown', handleFirstGesture, true);

    window.addEventListener('resize', () => {
      this.fx.resize();
      this.fireflies?.resize();
      this.gridView.redrawPills();
      if (this.playableTutorialActive && this.screen === 'playing') {
        this.measureTutorialHandPoints();
        this.renderTutorialHandFrame();
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      this.gridBoardResizeObserver = new ResizeObserver(() => {
        this.gridView.redrawPills();
        if (this.playableTutorialActive && this.screen === 'playing') {
          this.measureTutorialHandPoints();
          this.renderTutorialHandFrame();
        }
      });
      this.gridBoardResizeObserver.observe(this.gridBoardEl);
    }

    // Show the 7-second startup loading screen immediately while hydrating save in background
    this.startStartupLoadingScreen();

    // Render immediately with default save, then hydrate asynchronously
    syncDailyProgress(this.save);
    this.applySettingsToUI();
    this.refreshHomeUI();

    const loaded = await loadSaveData();
    this.loadingSaveHydrated = true;
    if (!this.hasNavigated) {
      this.save = loaded;
      this.prevCoins = this.save.coins;
      this.prevGems = this.save.gems;
      syncDailyProgress(this.save);
      this.applySettingsToUI();
      this.refreshHomeUI();
      this.syncWindowHandleState();
      if (this.loadingElapsedMs >= LOADING_DURATION_MS && !this.loadingFinished) {
        this.completeStartupLoading();
      }
    }

    registerAutoSave(() => this.buildSaveSnapshot());
  }

  private startStartupLoadingScreen(): void {
    this.screen = 'loading';
    this.loadingElapsedMs = 0;
    this.loadingFinished = false;
    this.loadingLastRenderedPct = -1;
    this.loadingLastTs = 0;
    this.screenLoading.classList.remove('is-fading-out');
    this.screenLoading.classList.add('is-active');
    this.screenHome.classList.remove('is-active');
    this.renderStartupLoadingProgress(0);
    this.syncWindowHandleState();

    const tick = (ts: number) => {
      if (this.loadingFinished || this.screen !== 'loading') {
        this.loadingRaf = 0;
        return;
      }
      if (this.loadingLastTs === 0) {
        this.loadingLastTs = ts;
      }
      const rawDt = Math.max(0, ts - this.loadingLastTs);
      this.loadingLastTs = ts;
      if (!this.paused) {
        // Cap per-frame delta so background tab pauses never jump past the animation
        this.advanceStartupLoading(Math.min(100, rawDt));
      }
      if (!this.loadingFinished && this.screen === 'loading') {
        this.loadingRaf = requestAnimationFrame(tick);
      } else {
        this.loadingRaf = 0;
      }
    };
    this.loadingRaf = requestAnimationFrame(tick);
  }

  private renderStartupLoadingProgress(fraction: number): void {
    const clamped = Math.max(0, Math.min(1, fraction));
    const pctFloat = clamped * 100;
    const pctInt = Math.min(100, Math.floor(pctFloat));
    this.loadingBarFill.style.width = `${pctFloat.toFixed(2)}%`;
    if (pctInt !== this.loadingLastRenderedPct) {
      this.loadingLastRenderedPct = pctInt;
      this.loadingStatusText.textContent = `LOADING... ${pctInt}%`;
      this.loadingProgressBar.setAttribute('aria-valuenow', String(pctInt));
    }
  }

  private advanceStartupLoading(dtMs: number): void {
    if (this.loadingFinished || this.screen !== 'loading') return;
    this.loadingElapsedMs = Math.min(LOADING_DURATION_MS, this.loadingElapsedMs + Math.max(0, dtMs));
    this.renderStartupLoadingProgress(this.loadingElapsedMs / LOADING_DURATION_MS);
    this.syncWindowHandleState();
    if (this.loadingElapsedMs >= LOADING_DURATION_MS) {
      this.completeStartupLoading();
    }
  }

  private completeStartupLoading(): void {
    if (this.loadingFinished) return;
    this.loadingFinished = true;
    if (this.loadingRaf) {
      cancelAnimationFrame(this.loadingRaf);
      this.loadingRaf = 0;
    }
    this.renderStartupLoadingProgress(1);

    // Crossfade loading screen out while revealing destination screen underneath
    this.screenLoading.classList.add('is-fading-out');
    if (this.loadingFadeTimer) {
      window.clearTimeout(this.loadingFadeTimer);
    }
    this.loadingFadeTimer = window.setTimeout(() => {
      this.screenLoading.classList.remove('is-fading-out');
      this.loadingFadeTimer = 0;
    }, 560);

    if (!this.save.tutorialCompleted) {
      // First-Time User Experience: transition directly into Level 1
      this.startPlayableTutorial(true);
    } else {
      // Returning player: transition smoothly to the Home Screen
      this.showScreen('title');
    }
  }

  private preloadBearSprites(): void {
    const urls = [
      'assets/sprites/bear_home.png',
      'assets/sprites/bear_sleep.png',
      'assets/sprites/bear_happy.png',
      'assets/sprites/bear_party.png',
      'assets/backgrounds/bg_gift_room_pastel_blue.png',
      'assets/sprites/gift_box_pastel_blue_closed.png',
      'assets/sprites/gift_box_pastel_blue_open.png',
      'assets/sprites/treasure_chest_open.png',
    ];
    for (const url of urls) {
      const img = new Image();
      img.src = url;
    }
    preloadPuzzleBackgrounds();
  }

  private bindUIEvents(): void {
    const unlockOnce = () => {
      this.audio.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true });

    // Home screen
    document.getElementById('btn-play-main')!.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      if (!this.save.tutorialCompleted && this.save.currentLevel === 1) {
        this.startPlayableTutorial(true);
      } else {
        this.startLevel(this.save.currentLevel);
      }
    });

    document.getElementById('btn-level-map')!.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.openLevelMap();
    });

    // Separate Mystery Theme category (Home & Activities)
    const handleMysteryThemeClick = () => {
      this.audio.unlock();
      this.audio.playTap();
      this.closeModal(this.modalActivities);
      this.startMysteryThemeMode();
    };
    this.btnHomeMysteryTheme?.addEventListener('click', handleMysteryThemeClick);
    this.btnActivitiesMysteryTheme?.addEventListener('click', handleMysteryThemeClick);

    // Bottom Navigation Bar: SHOP • SPIN • ACTIVITIES
    document.getElementById('btn-open-activities')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.openActivitiesModal();
    });

    document.getElementById('btn-open-shop')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.openShopScreen();
    });

    document.getElementById('btn-home-spin')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.openSpinWheelModal();
    });

    document.getElementById('btn-open-stats')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.openStatsModal();
    });

    document.getElementById('btn-stats-map')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.closeModal(this.modalStats);
      this.openLevelMap();
    });

    this.btnDailyStreak.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.closeModal(this.modalActivities);
      this.openDailyModal();
    });

    // Daily Challenge triggers (Home pill + Activities Hub card)
    const handleDailyChallengeClick = () => {
      this.audio.unlock();
      if (!this.isDailyChallengeUnlocked()) {
        this.audio.playMiss();
        this.showToast(
          `Daily Puzzle unlocks at Level ${DAILY_CHALLENGE_UNLOCK_LEVEL}! (Currently Lv. ${this.save.highestUnlocked})`,
        );
        return;
      }
      this.audio.playTap();
      this.closeModal(this.modalActivities);
      this.startDailyChallenge();
    };

    this.btnDailyChallenge?.addEventListener('click', handleDailyChallengeClick);
    this.btnActivitiesDaily?.addEventListener('click', handleDailyChallengeClick);

    this.btnSpinWheel?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.closeModal(this.modalActivities);
      this.openSpinWheelModal();
    });

    this.btnMysteryGift?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.closeModal(this.modalActivities);
      this.openMysteryGiftRoom();
    });

    // Spin Wheel modal buttons
    this.btnSpinNow.addEventListener('click', () => {
      this.audio.unlock();
      this.executeSpinWheel();
    });

    this.btnSpinAd.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.watchAdForExtraSpin();
    });

    // Full-Screen Mystery Gift Room buttons
    this.giftBoxesRow.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.room-gift-btn');
      if (!btn) return;
      this.audio.unlock();
      const idx = Number(btn.dataset.boxIndex ?? -1);
      if (idx >= 0 && idx <= 2) {
        this.handlePickMysteryBox(idx);
      }
    });

    this.giftRoomBackBtn.addEventListener('click', () => {
      if (this.giftRevealLocked) return;
      this.audio.playTap();
      this.leaveMysteryGiftRoom();
    });

    this.btnGiftCollect.addEventListener('click', () => {
      if (this.giftRevealLocked) return;
      this.audio.playTap();
      if (this.getTotalAvailableMysteryGifts() > 0) {
        this.openMysteryGiftRoom();
      } else {
        this.leaveMysteryGiftRoom();
      }
    });

    // In-room Mystery Gift IAP purchase buttons ($0.99 for 1, $1.99 for 2)
    this.giftRoomShopBar?.querySelectorAll<HTMLButtonElement>('[data-gift-pack]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.giftRevealLocked) return;
        this.audio.unlock();
        const packId = btn.dataset.giftPack ?? '';
        this.handleShopPackPurchase(packId);
      });
    });

    // Currency pills -> Full-Screen Shop
    for (const id of [
      'home-coins-btn',
      'home-gems-btn',
      'map-coins-btn',
      'map-gems-btn',
      'game-coins-btn',
      'game-gems-btn',
    ]) {
      document.getElementById(id)?.addEventListener('click', () => {
        if ((id === 'game-coins-btn' || id === 'game-gems-btn') && this.isFtueHudLocked()) {
          return;
        }
        this.audio.unlock();
        this.audio.playTap();
        this.openShopScreen();
      });
    }

    // Daily Streak modal buttons
    this.btnClaimDaily.addEventListener('click', () => {
      this.audio.unlock();
      this.claimDailyReward();
    });

    document.getElementById('btn-daily-ad-coins')!.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.watchAdForCoins();
    });

    document.getElementById('btn-daily-ad-gems')!.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.watchAdForGems();
    });

    // Full-Screen Shop buttons
    this.shopBackBtn.addEventListener('click', () => {
      this.audio.playTap();
      this.leaveShopScreen();
    });

    document.getElementById('btn-shop-ad-coins')!.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.watchAdForCoins();
    });

    document.getElementById('btn-shop-ad-gems')!.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.watchAdForGems();
    });

    document.getElementById('btn-shop-ad-spin')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.watchAdForExtraSpin();
    });

    this.screenShop.querySelectorAll<HTMLButtonElement>('[data-shop-pack]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        const packId = btn.dataset.shopPack ?? '';
        this.handleShopPackPurchase(packId);
      });
    });

    // Power-up choice modal buttons
    this.btnPowerupFreeHint.addEventListener('click', () => {
      this.audio.unlock();
      this.handlePowerupFreeHintChoice();
    });

    this.btnPowerupCurrency.addEventListener('click', () => {
      this.audio.unlock();
      this.handlePowerupCurrencyChoice();
    });

    this.btnPowerupAd.addEventListener('click', () => {
      this.audio.unlock();
      this.handlePowerupAdChoice();
    });

    document.getElementById('btn-powerup-get-more')!.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.closeModal(this.modalPowerup);
      this.openShopScreen();
    });

    // Chapter Complete Popup -> NEXT continues to next chapter (or Home after Chapter 4)
    this.btnChapterNext.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      const meta = this.pendingChapterMeta;
      this.pendingChapterMeta = null;
      this.closeModal(this.modalChapterComplete);
      this.isDailyChallengeMode = false;
      this.isMysteryThemeMode = false;
      if (meta && meta.nextLevel !== null) {
        this.startLevel(meta.nextLevel);
        this.showToast(meta.unlockNote);
      } else {
        this.refreshHomeUI();
        this.showScreen('title');
        this.showToast('All 4 Chapters Mastered! Replay any level anytime ✨');
      }
    });

    this.btnChapterMenu?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.pendingChapterMeta = null;
      this.closeModal(this.modalChapterComplete);
      this.isDailyChallengeMode = false;
      this.isMysteryThemeMode = false;
      this.refreshHomeUI();
      this.showScreen('title');
    });

    this.completeDailyBar.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.openDailyModal();
    });

    document.getElementById('home-bear-btn')?.addEventListener('click', () => {
      this.audio.unlock();
      this.cheerHomeBear();
    });

    this.homeMascotHalo?.addEventListener('click', () => {
      this.audio.unlock();
      this.cheerHomeBear();
    });

    this.homeEmblemBtn?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSparkle();
      const frameRect = this.phoneFrame.getBoundingClientRect();
      const embRect = this.homeEmblemBtn?.getBoundingClientRect();
      if (embRect && embRect.width > 0) {
        const cx = embRect.left - frameRect.left + embRect.width * 0.5;
        const cy = embRect.top - frameRect.top + embRect.height * 0.5;
        this.fx.burstHeartsAndStars(cx, cy, 10);
      }
    });

    this.gameBearImg?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSparkle();
      this.cheerBear();
    });

    this.partyBearImg?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSparkle();
      this.celebratePartyBear();
    });

    this.btnRemoveAds.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playSparkle();
      if (this.save.adsRemoved) {
        this.showToast('Ad-Free Cosy Mode is active! ✨');
        return;
      }
      this.save.adsRemoved = true;
      this.saveNow();
      this.refreshHomeUI();
      this.refreshHintBadges();
      this.showToast('Ads removed! Enjoy uninterrupted WordSpin ✨');
    });

    // Map screen
    document.getElementById('map-back-btn')!.addEventListener('click', () => {
      this.audio.playTap();
      this.showScreen('title');
    });

    document.getElementById('map-tier-tabs')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.tier-tab');
      if (!btn) return;
      this.audio.playTap();
      const tierIdx = Number(btn.dataset.tier || 0);
      const tier = TIER_RANGES[tierIdx] || TIER_RANGES[0];
      this.syncMapTierUI(tierIdx);
      this.scrollMapToLevel(tier.start, true, 'top');
    });

    this.mapGridScroll.addEventListener(
      'scroll',
      () => {
        if (!this.screenMap.classList.contains('is-active')) return;
        if (this.mapScrollRaf) return;
        this.mapScrollRaf = requestAnimationFrame(() => {
          this.mapScrollRaf = 0;
          this.updateContinuousMapViewport(false);
        });
      },
      { passive: true },
    );

    window.addEventListener('resize', () => {
      if (!this.screenMap.classList.contains('is-active')) return;
      this.syncContinuousMapLayout();
      this.updateContinuousMapViewport(true);
    });

    // Game top & bottom controls
    document.getElementById('game-home-btn')!.addEventListener('click', () => {
      if (this.isFtueHudLocked()) return;
      this.audio.playTap();
      if (this.playableTutorialActive) {
        this.exitPlayableTutorialToHome();
        return;
      }
      this.saveNow();
      this.isDailyChallengeMode = false;
      this.isMysteryThemeMode = false;
      this.stopTimer();
      this.refreshHomeUI();
      this.showScreen('title');
    });

    this.btnSkipPlayableTutorial.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.exitPlayableTutorialToHome();
    });

    document.getElementById('game-extra-clue-btn')?.addEventListener('click', () => {
      if (this.isFtueHudLocked()) return;
      this.audio.unlock();
      this.useHintOrExtraClue(true);
    });

    document.getElementById('btn-hint')!.addEventListener('click', () => {
      if (this.isFtueHudLocked()) return;
      this.audio.unlock();
      this.useHintOrExtraClue(false);
    });

    document.getElementById('btn-shuffle')!.addEventListener('click', () => {
      if (this.isFtueHudLocked()) return;
      this.audio.unlock();
      this.handleShuffleAction();
    });

    document.getElementById('btn-zap')!.addEventListener('click', () => {
      if (this.isFtueHudLocked()) return;
      this.audio.unlock();
      this.handleZapDecoys();
    });

    // Tutorial triggers (? buttons on Home & Gameplay)
    document.getElementById('home-tutorial-btn')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.startPlayableTutorial(false);
    });

    document.getElementById('game-tutorial-btn')?.addEventListener('click', () => {
      if (this.isFtueHudLocked()) return;
      this.audio.unlock();
      this.audio.playTap();
      this.openTutorial(false);
    });

    this.btnTutorialSkip.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.finishTutorial(false);
    });

    this.btnTutorialPrev.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      if (this.tutorialStep > 0) {
        this.tutorialStep--;
        this.renderTutorialStep();
      }
    });

    this.btnTutorialNext.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      if (this.tutorialStep < 4) {
        this.tutorialStep++;
        this.renderTutorialStep();
      } else {
        this.finishTutorial(this.tutorialLaunchedFromFirstStart && this.screen === 'title');
      }
    });

    this.tutorialDots.addEventListener('click', (e) => {
      const dot = (e.target as HTMLElement).closest<HTMLButtonElement>('.tutorial-dot');
      if (!dot) return;
      const step = Number(dot.dataset.step ?? 0);
      if (step >= 0 && step <= 4) {
        this.audio.unlock();
        this.audio.playTap();
        this.tutorialStep = step;
        this.renderTutorialStep();
      }
    });

    // Settings buttons
    document.getElementById('home-settings-btn')!.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.openModal(this.modalSettings);
    });

    document.getElementById('game-settings-btn')!.addEventListener('click', () => {
      if (this.isFtueHudLocked()) return;
      this.audio.unlock();
      this.audio.playTap();
      this.openModal(this.modalSettings);
    });

    this.toggleSound.addEventListener('change', () => {
      this.save.settings.soundEnabled = this.toggleSound.checked;
      if (this.save.settings.soundEnabled) {
        this.audio.unlock();
      }
      this.audio.setEnabled(this.save.settings.soundEnabled);
      if (this.save.settings.soundEnabled) this.audio.playTap();
      this.syncWindowHandleState();
      this.saveNow();
    });

    this.toggleHaptics.addEventListener('change', () => {
      this.save.settings.hapticsEnabled = this.toggleHaptics.checked;
      triggerHaptic(15, this.save.settings.hapticsEnabled);
      this.saveNow();
    });

    this.toggleDark.addEventListener('change', () => {
      this.save.settings.darkMode = this.toggleDark.checked;
      this.applySettingsToUI();
      this.audio.playTap();
      this.saveNow();
    });

    document.getElementById('btn-how-to-play')!.addEventListener('click', () => {
      this.audio.playTap();
      this.closeModal(this.modalSettings);
      this.startPlayableTutorial(false);
    });

    document.getElementById('btn-restore-purchases')!.addEventListener('click', () => {
      this.audio.playTap();
      this.showToast(
        this.save.adsRemoved
          ? 'Your Remove Ads purchase is already active!'
          : 'No prior purchases found on this device.',
      );
    });

    document.getElementById('btn-privacy')!.addEventListener('click', () => {
      this.audio.playTap();
      this.infoModalTitle.textContent = 'PRIVACY & TERMS';
      this.infoModalBody.innerHTML = `
        <p><strong>WordSpin</strong> stores your level progress, coins, red gems, daily streak, stars, and cosy settings locally so you can play offline anytime.</p>
        <p>We do not collect personal information. Optional rewarded ads are clearly labelled and never interrupt an active puzzle.</p>
      `;
      this.openModal(this.modalInfo);
    });

    // Level complete actions
    this.btnDoubleCoins.addEventListener('click', () => {
      if (this.doubledCoinsThisLevel || !this.levelData || this.adActive) return;
      this.audio.unlock();
      this.audio.playTap();
      window.clearTimeout(this.pendingInterstitialTimer);
      this.pendingInterstitialTimer = 0;
      const completedLevel = this.levelData.config.level;
      const bonus = this.levelData.config.coinReward;
      window.AdMobHooks?.showRewardedAd(
        (rewarded) => {
          if (
            !rewarded ||
            !this.levelData ||
            this.doubledCoinsThisLevel ||
            this.levelData.config.level !== completedLevel
          ) {
            return;
          }
          this.save.coins += bonus;
          this.doubledCoinsThisLevel = true;
          this.btnDoubleCoins.disabled = true;
          this.btnDoubleCoins.classList.add('is-claimed');
          this.btnDoubleCoins.textContent = `✓ COINS DOUBLED! (+${bonus * 2})`;
          this.animateNumber(
            this.completeCoinsText,
            bonus,
            bonus * 2,
            480,
            (n) => `+${n} COINS`,
          );
          this.refreshCoinDisplays();
          this.audio.playSparkle();
          this.fx.celebrateConfetti();
          this.celebratePartyBear();
          triggerHaptic([16, 28, 20], this.save.settings.hapticsEnabled);
          this.saveNow();
          this.syncWindowHandleState();
        },
        'Double Level Coins',
        true,
      );
    });

    this.btnNextLevel.addEventListener('click', () => {
      this.audio.playTap();
      this.closeModal(this.modalComplete);
      if (this.returnHomeAfterComplete) {
        this.returnHomeAfterComplete = false;
        this.isDailyChallengeMode = false;
        this.isMysteryThemeMode = false;
        this.refreshHomeUI();
        this.showScreen('title');
        this.showToast('Welcome! Explore Levels, Shop & Activities ✨');
        return;
      }
      if (this.isMysteryThemeMode) {
        this.startMysteryThemeMode();
        return;
      }
      if (this.isDailyChallengeMode) {
        this.isDailyChallengeMode = false;
        this.startLevel(this.save.currentLevel);
        return;
      }
      const nextLvl = Math.min(1000, (this.levelData?.config.level ?? this.save.currentLevel) + 1);
      this.startLevel(nextLvl);
    });

    this.btnFtueNext.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.handleCongratsNext();
    });

    this.btnCongratsDouble.addEventListener('click', () => {
      if (this.doubledCoinsThisLevel || !this.levelData || this.adActive) return;
      this.audio.unlock();
      this.audio.playTap();
      window.clearTimeout(this.pendingInterstitialTimer);
      this.pendingInterstitialTimer = 0;
      const completedLevel = this.levelData.config.level;
      const bonus = this.levelData.config.coinReward;
      window.AdMobHooks?.showRewardedAd(
        (rewarded) => {
          if (
            !rewarded ||
            !this.levelData ||
            this.doubledCoinsThisLevel ||
            this.levelData.config.level !== completedLevel
          ) {
            return;
          }
          this.save.coins += bonus;
          this.doubledCoinsThisLevel = true;
          this.btnCongratsDouble.disabled = true;
          this.btnCongratsDouble.classList.add('is-claimed');
          this.btnCongratsDouble.textContent = `✓ COINS DOUBLED! (+${bonus * 2})`;
          this.congratsSubtitleHeading.textContent = 'COINS DOUBLED!';
          this.animateNumber(
            this.ftueRewardCoins,
            bonus,
            bonus * 2,
            480,
            (n) => `+${n}`,
          );
          this.refreshCoinDisplays();
          this.audio.playSparkle();
          this.triggerCongratsFireworks();
          triggerHaptic([16, 28, 20], this.save.settings.hapticsEnabled);
          this.saveNow();
          this.syncWindowHandleState();
        },
        'Double Level Coins',
        true,
      );
    });

    this.btnCongratsMenu.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playTap();
      this.pendingCongratsOnNext = null;
      this.closeModal(this.modalFtueComplete);
      this.returnHomeAfterComplete = false;
      this.isDailyChallengeMode = false;
      this.isMysteryThemeMode = false;
      this.refreshHomeUI();
      this.showScreen('title');
    });

    document.getElementById('btn-complete-menu')!.addEventListener('click', () => {
      this.audio.playTap();
      this.closeModal(this.modalComplete);
      this.returnHomeAfterComplete = false;
      this.isDailyChallengeMode = false;
      this.isMysteryThemeMode = false;
      this.refreshHomeUI();
      this.showScreen('title');
    });

    // Close modal buttons
    document.querySelectorAll<HTMLElement>('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.closeModal;
        if (id === 'modal-spin' && this.isSpinning) return;
        this.audio.playTap();
        if (id) {
          const el = document.getElementById(id);
          if (el) this.closeModal(el);
        }
      });
    });

    // Dismiss dismissible modals when tapping outside the card or pressing Escape
    for (const backdrop of [
      this.modalSettings,
      this.modalInfo,
      this.modalDaily,
      this.modalActivities,
      this.modalStats,
      this.modalPowerup,
      this.modalSpin,
      this.modalTutorial,
    ]) {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          if (backdrop === this.modalSpin && this.isSpinning) return;
          this.audio.playTap();
          if (backdrop === this.modalTutorial) {
            this.finishTutorial(false);
          } else {
            this.closeModal(backdrop);
          }
        }
      });
    }

    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (this.adActive || !this.modalAd.hidden) {
        return;
      }
      if (!this.modalFtueComplete.hidden) {
        this.handleCongratsNext();
      } else if (!this.modalChapterComplete.hidden) {
        this.btnChapterNext.click();
      } else if (!this.modalComplete.hidden) {
        this.btnNextLevel.click();
      } else if (!this.modalTutorial.hidden) {
        this.finishTutorial(false);
      } else if (!this.modalPowerup.hidden) {
        this.closeModal(this.modalPowerup);
      } else if (!this.modalSpin.hidden) {
        if (!this.isSpinning) this.closeModal(this.modalSpin);
      } else if (!this.modalActivities.hidden) {
        this.closeModal(this.modalActivities);
      } else if (!this.modalStats.hidden) {
        this.closeModal(this.modalStats);
      } else if (!this.modalDaily.hidden) {
        this.closeModal(this.modalDaily);
      } else if (!this.modalInfo.hidden) {
        this.closeModal(this.modalInfo);
      } else if (!this.modalSettings.hidden) {
        this.closeModal(this.modalSettings);
      } else if (this.screen === 'shop') {
        this.leaveShopScreen();
      } else if (this.screen === 'giftroom' && !this.giftRevealLocked) {
        this.leaveMysteryGiftRoom();
      }
    });
  }

  private applySettingsToUI(): void {
    document.body.classList.toggle('dark-mode', this.save.settings.darkMode);
    this.toggleSound.checked = this.save.settings.soundEnabled;
    this.toggleHaptics.checked = this.save.settings.hapticsEnabled;
    this.toggleDark.checked = this.save.settings.darkMode;
    this.audio.setEnabled(this.save.settings.soundEnabled);
  }

  private triggerElementPop(el: HTMLElement | null, className: string): void {
    if (!el) return;
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
    el.addEventListener(
      'animationend',
      () => {
        el.classList.remove(className);
      },
      { once: true },
    );
  }

  private spawnFloatingJuice(
    x: number,
    y: number,
    text: string,
    variant: 'coin' | 'gem' | 'heart' = 'coin',
  ): void {
    const el = document.createElement('div');
    el.className = `floating-juice-pop is-${variant}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.phoneFrame.appendChild(el);
    const cleanup = () => {
      if (el.parentNode) el.parentNode.removeChild(el);
    };
    el.addEventListener('animationend', cleanup, { once: true });
    window.setTimeout(cleanup, 1100);
  }

  private refreshCoinDisplays(): void {
    this.save.coins = Number.isFinite(this.save.coins) ? Math.max(0, Math.floor(this.save.coins)) : 0;
    this.save.gems = Number.isFinite(this.save.gems) ? Math.max(0, Math.floor(this.save.gems)) : 0;
    this.save.hints = Number.isFinite(this.save.hints) ? Math.max(0, Math.floor(this.save.hints)) : 0;
    this.save.extraSpins = Number.isFinite(this.save.extraSpins) ? Math.max(0, Math.floor(this.save.extraSpins)) : 0;
    this.save.extraMysteryGifts = Number.isFinite(this.save.extraMysteryGifts)
      ? Math.max(0, Math.floor(this.save.extraMysteryGifts))
      : 0;

    const coinsIncreased = this.save.coins > this.prevCoins;
    const gemsIncreased = this.save.gems > this.prevGems;
    this.prevCoins = this.save.coins;
    this.prevGems = this.save.gems;

    const coinsVal = String(this.save.coins);
    const coinsFormatted = this.save.coins.toLocaleString('en-GB');
    const gemsVal = String(this.save.gems);
    if (this.homeCoins) this.homeCoins.textContent = coinsFormatted;
    if (this.homeGems) this.homeGems.textContent = gemsVal;
    if (this.mapCoins) this.mapCoins.textContent = coinsVal;
    if (this.mapGems) this.mapGems.textContent = gemsVal;
    this.gameCoins.textContent = coinsVal;
    this.gameGems.textContent = gemsVal;
    this.shopCoinsVal.textContent = coinsFormatted;
    this.shopGemsVal.textContent = gemsVal;
    this.giftCoinsVal.textContent = coinsFormatted;
    this.giftGemsVal.textContent = gemsVal;

    if (coinsIncreased) {
      for (const id of ['home-coins-btn', 'map-coins-btn', 'game-coins-btn']) {
        this.triggerElementPop(document.getElementById(id), 'is-currency-pop');
      }
      this.triggerElementPop(this.shopCoinsVal.closest<HTMLElement>('.shop-bal-pill'), 'is-currency-pop');
      this.triggerElementPop(this.giftCoinsVal.closest<HTMLElement>('.shop-bal-pill'), 'is-currency-pop');
    }
    if (gemsIncreased) {
      for (const id of ['home-gems-btn', 'map-gems-btn', 'game-gems-btn']) {
        this.triggerElementPop(document.getElementById(id), 'is-currency-pop');
      }
      this.triggerElementPop(this.shopGemsVal.closest<HTMLElement>('.shop-bal-pill'), 'is-currency-pop');
      this.triggerElementPop(this.giftGemsVal.closest<HTMLElement>('.shop-bal-pill'), 'is-currency-pop');
    }
  }

  private getDailyRewardAmounts(): { coins: number; gems: number } {
    const effectiveStreak = Math.max(
      1,
      this.save.levelsCompletedToday >= DAILY_GOAL_LEVELS
        ? this.save.dailyStreak
        : this.save.dailyStreak + 1,
    );
    const bonusSteps = Math.min(Math.max(0, effectiveStreak - 1), 7);
    return {
      coins: 50 + bonusSteps * 10,
      gems: 10 + bonusSteps * 2,
    };
  }

  private refreshDailyUI(): void {
    syncDailyProgress(this.save);
    const done = this.save.levelsCompletedToday;
    const capped = Math.min(DAILY_GOAL_LEVELS, done);
    const claimable = done >= DAILY_GOAL_LEVELS && !this.save.dailyRewardClaimedToday;
    const rewards = this.getDailyRewardAmounts();

    this.homeStreakLabel.textContent = `Streak: ${this.save.dailyStreak}`;
    this.homeDailyLabel.textContent = `Daily: ${capped}/${DAILY_GOAL_LEVELS}`;
    this.homeDailyTag.hidden = !claimable;
    this.btnDailyStreak.classList.toggle('is-claimable', claimable);

    this.dailyModalStreak.textContent = String(this.save.dailyStreak);
    this.dailyModalCount.textContent = `${capped} / ${DAILY_GOAL_LEVELS} Levels`;

    const steps = this.dailyStepsTrack.querySelectorAll('.daily-step');
    steps.forEach((stepEl, idx) => {
      stepEl.classList.toggle('is-filled', idx < capped);
    });

    this.dailyRewardCoins.textContent = `+${rewards.coins} Coins`;
    this.dailyRewardGems.textContent = `+${rewards.gems} Gems`;

    if (this.save.dailyRewardClaimedToday) {
      this.btnClaimDaily.disabled = true;
      this.btnClaimDaily.textContent = '✓ Daily Chest Claimed Today';
    } else if (claimable) {
      this.btnClaimDaily.disabled = false;
      this.btnClaimDaily.textContent = `CLAIM +${rewards.coins} 🪙 & +${rewards.gems} 💎`;
    } else {
      const rem = DAILY_GOAL_LEVELS - capped;
      this.btnClaimDaily.disabled = true;
      this.btnClaimDaily.textContent = `Complete ${rem} more level${rem === 1 ? '' : 's'} to Claim`;
    }

    if (claimable) {
      this.completeDailyBar.classList.add('is-claimable');
      this.completeDailyText.textContent = `🎁 Daily Goal Complete! Tap to Claim +${rewards.coins} 🪙 & +${rewards.gems} 💎`;
    } else if (this.save.dailyRewardClaimedToday) {
      this.completeDailyBar.classList.remove('is-claimable');
      this.completeDailyText.textContent = `🔥 Streak: ${this.save.dailyStreak} • Daily Chest Claimed ✓`;
    } else {
      this.completeDailyBar.classList.remove('is-claimable');
      this.completeDailyText.textContent = `🔥 Daily Goal: ${capped}/${DAILY_GOAL_LEVELS} • Streak: ${this.save.dailyStreak}`;
    }
  }

  private triggerCardAnimation(modalEl: HTMLElement): void {
    const card = modalEl.querySelector<HTMLElement>('.modal-card');
    if (!card) return;
    card.classList.remove('is-animating');
    void card.offsetWidth;
    card.classList.add('is-animating');
  }

  private animateNumber(
    el: HTMLElement,
    from: number,
    to: number,
    durationMs: number,
    format: (n: number) => string,
  ): void {
    const prevRaf = this.numberAnimRafs.get(el);
    if (prevRaf) {
      cancelAnimationFrame(prevRaf);
      this.numberAnimRafs.delete(el);
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / Math.max(1, durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      const val = Math.round(from + (to - from) * eased);
      el.textContent = format(val);
      if (t < 1) {
        this.numberAnimRafs.set(el, requestAnimationFrame(step));
      } else {
        this.numberAnimRafs.delete(el);
      }
    };
    el.textContent = format(from);
    this.numberAnimRafs.set(el, requestAnimationFrame(step));
  }

  private openDailyModal(): void {
    this.refreshCoinDisplays();
    this.refreshDailyUI();
    this.openModal(this.modalDaily);
    this.triggerCardAnimation(this.modalDaily);
    if (this.save.dailyStreak > 0) {
      this.animateNumber(this.dailyModalStreak, 0, this.save.dailyStreak, 480, (n) => String(n));
    }
    const frameRect = this.phoneFrame.getBoundingClientRect();
    this.fx.burstAt(frameRect.width * 0.5, frameRect.height * 0.34, 14, '#FF9E5E');
  }

  private openActivitiesModal(): void {
    this.refreshDailyUI();
    this.refreshHomeFeatureDock();
    this.openModal(this.modalActivities);
    this.triggerCardAnimation(this.modalActivities);
  }

  private openStatsModal(): void {
    const totalStars = Object.values(this.save.starsByLevel).reduce((sum, s) => sum + s, 0);
    const chapterNum = Math.max(1, Math.ceil(this.save.currentLevel / 10));
    this.statLevelsUnlocked.textContent = `${this.save.highestUnlocked.toLocaleString('en-GB')} / 1,000`;
    this.statTotalStars.textContent = `★ ${totalStars.toLocaleString('en-GB')}`;
    this.statDailyStreak.textContent = `🔥 ${this.save.dailyStreak}`;
    this.statWordsFound.textContent = this.save.usedWords.length.toLocaleString('en-GB');
    this.statThemesExplored.textContent = `${this.save.usedThemes.length} / ${getThemeCount().toLocaleString('en-GB')}`;
    this.statCurrentChapter.textContent = `Chapter ${chapterNum}`;
    this.openModal(this.modalStats);
    this.triggerCardAnimation(this.modalStats);
  }

  public openShopScreen(): void {
    this.hasNavigated = true;
    if (this.screen !== 'shop' && this.screen !== 'giftroom') {
      this.previousScreenBeforeOverlay = this.screen;
    }
    this.closeAllModals();
    this.refreshCoinDisplays();
    this.refreshRemoveAdsButton();
    if (this.shopFreeHintsTag) {
      this.shopFreeHintsTag.textContent = `${this.save.hints} Free Hint${this.save.hints === 1 ? '' : 's'} Owned`;
    }
    this.showScreen('shop');
  }

  private leaveShopScreen(): void {
    const dest =
      this.previousScreenBeforeOverlay === 'playing' ||
      this.previousScreenBeforeOverlay === 'levelmap'
        ? this.previousScreenBeforeOverlay
        : 'title';
    if (dest === 'title') {
      this.refreshHomeUI();
    }
    this.showScreen(dest);
  }

  private handleShopPackPurchase(packId: string): void {
    let coinsAdded = 0;
    let gemsAdded = 0;
    let rewardHeading = 'TREASURE UNLOCKED!';
    let rewardNote = 'Your gold and gems have been added!';

    if (packId === 'hint_bundle_299') {
      coinsAdded = 300;
      gemsAdded = 60;
      this.save.coins += coinsAdded;
      this.save.gems += gemsAdded;
      this.save.hints += 3;
      rewardHeading = 'BUNDLE UNLOCKED!';
      rewardNote = '+3 Free Hints also added to your pouch!';
      this.showToast('💡 Bundle unlocked: +300 🪙, +60 💎 & +3 Free Hints (No Ad)!');
    } else if (packId === 'mystery_gift_1') {
      this.save.extraMysteryGifts += 1;
      this.showToast('🎁 +1 Pastel Blue Mystery Gift added! Ready to open!');
    } else if (packId === 'mystery_gift_2') {
      this.save.extraMysteryGifts += 2;
      this.showToast('🎁🎁 +2 Pastel Blue Mystery Gifts added! Ready to open!');
    } else if (packId === 'coins_250') {
      coinsAdded = 250;
      this.save.coins += coinsAdded;
      rewardHeading = 'GOLD REWARD EARNED!';
      rewardNote = 'Shiny gold coins added to your treasury!';
      this.showToast('🪙 +250 Gold Coins added! Thank you!');
    } else if (packId === 'coins_750') {
      coinsAdded = 750;
      this.save.coins += coinsAdded;
      rewardHeading = 'GOLD TREASURE EARNED!';
      rewardNote = 'A grand stash of gold coins is yours!';
      this.showToast('💰 +750 Gold Coins added! Thank you!');
    } else if (packId === 'gems_60') {
      gemsAdded = 60;
      this.save.gems += gemsAdded;
      rewardHeading = 'DIAMOND REWARD EARNED!';
      rewardNote = 'Sparkling red gems added to your pouch!';
      this.showToast('💎 +60 Red Gems added! Thank you!');
    } else if (packId === 'gems_200') {
      gemsAdded = 200;
      this.save.gems += gemsAdded;
      rewardHeading = 'DIAMOND TREASURE EARNED!';
      rewardNote = 'A royal haul of sparkling gems is yours!';
      this.showToast('👑 +200 Red Gems added! Thank you!');
    } else if (packId === 'starter_bundle') {
      coinsAdded = 300;
      gemsAdded = 50;
      this.save.coins += coinsAdded;
      this.save.gems += gemsAdded;
      this.save.extraSpins += 2;
      rewardHeading = 'STARTER BUNDLE CLAIMED!';
      rewardNote = '+2 Bonus Spins also added!';
      this.showToast('🎁 Starter Bundle unlocked: +300 🪙, +50 💎 & +2 Spins!');
    } else if (packId === 'exchange_gems') {
      if (this.save.coins < 120) {
        this.audio.playMiss();
        this.showToast('Need 120 Gold Coins! Watch a free ad above for +50 Coins.');
        return;
      }
      this.save.coins -= 120;
      gemsAdded = 20;
      this.save.gems += gemsAdded;
      rewardHeading = 'DIAMONDS EXCHANGED!';
      rewardNote = 'Sparkling red gems added to your pouch!';
      this.showToast('💎 Exchanged 120 Coins for +20 Red Gems!');
    } else if (packId === 'exchange_spin') {
      if (this.save.coins < 100) {
        this.audio.playMiss();
        this.showToast('Need 100 Gold Coins! Watch a free ad above for +50 Coins.');
        return;
      }
      this.save.coins -= 100;
      this.save.extraSpins += 1;
      this.showToast('🎡 Exchanged 100 Coins for +1 Bonus Spin!');
    } else {
      return;
    }

    this.audio.playSparkle();
    this.fx.celebrateConfetti();
    triggerHaptic([16, 26, 18], this.save.settings.hapticsEnabled);
    this.refreshCoinDisplays();
    this.refreshHomeFeatureDock();
    if (this.shopFreeHintsTag) {
      this.shopFreeHintsTag.textContent = `${this.save.hints} Free Hint${this.save.hints === 1 ? '' : 's'} Owned`;
    }
    this.saveNow();
    this.syncWindowHandleState();

    // If the player bought Mystery Gift(s) while inside the Mystery Gift Room, immediately ready the 3 boxes!
    if ((packId === 'mystery_gift_1' || packId === 'mystery_gift_2') && this.screen === 'giftroom') {
      this.openMysteryGiftRoom();
      return;
    }

    if (coinsAdded > 0 || gemsAdded > 0) {
      this.showCongratsPopup({
        heading: rewardHeading,
        coins: coinsAdded,
        gems: gemsAdded,
        stars: 3,
        note: rewardNote,
      });
    }
  }

  public claimDailyReward(): boolean {
    syncDailyProgress(this.save);
    if (this.save.levelsCompletedToday < DAILY_GOAL_LEVELS || this.save.dailyRewardClaimedToday) {
      return false;
    }
    const rewards = this.getDailyRewardAmounts();
    this.save.coins += rewards.coins;
    this.save.gems += rewards.gems;
    this.save.dailyRewardClaimedToday = true;

    this.audio.playLevelComplete();
    triggerHaptic([18, 30, 22], this.save.settings.hapticsEnabled);
    this.refreshCoinDisplays();
    this.refreshDailyUI();
    this.saveNow();
    this.syncWindowHandleState();
    this.showCongratsPopup({
      heading: 'DAILY REWARD CLAIMED!',
      coins: rewards.coins,
      gems: rewards.gems,
      stars: 3,
      note: 'Wonderful streak! Come back tomorrow for even more treasure.',
    });
    return true;
  }

  private watchAdForCoins(): void {
    if (this.adActive || !this.modalAd.hidden) return;
    window.AdMobHooks?.showRewardedAd(
      (rewarded) => {
        if (!rewarded) return;
        this.save.coins += AD_REWARD_COINS;
        this.refreshCoinDisplays();
        this.audio.playSparkle();
        triggerHaptic(16, this.save.settings.hapticsEnabled);
        this.saveNow();
        this.syncWindowHandleState();
        this.showCongratsPopup({
          heading: 'GOLD REWARD EARNED!',
          coins: AD_REWARD_COINS,
          gems: 0,
          stars: 3,
          note: 'Shiny gold coins added to your pouch!',
        });
      },
      `Free +${AD_REWARD_COINS} Gold Coins`,
      true,
    );
  }

  private watchAdForGems(): void {
    if (this.adActive || !this.modalAd.hidden) return;
    window.AdMobHooks?.showRewardedAd(
      (rewarded) => {
        if (!rewarded) return;
        this.save.gems += AD_REWARD_GEMS;
        this.refreshCoinDisplays();
        this.audio.playSparkle();
        triggerHaptic(16, this.save.settings.hapticsEnabled);
        this.saveNow();
        this.syncWindowHandleState();
        this.showCongratsPopup({
          heading: 'DIAMOND REWARD EARNED!',
          coins: 0,
          gems: AD_REWARD_GEMS,
          stars: 3,
          note: 'Sparkling red gems added to your pouch!',
        });
      },
      `Free +${AD_REWARD_GEMS} Red Gems`,
      true,
    );
  }

  private isDailyChallengeUnlocked(): boolean {
    return this.save.highestUnlocked >= DAILY_CHALLENGE_UNLOCK_LEVEL;
  }

  private isDailyChallengeCompletedToday(): boolean {
    return this.save.dailyChallengeCompletedDate === getLocalDateKey();
  }

  private hasFreeSpinToday(): boolean {
    return this.save.freeSpinUsedDate !== getLocalDateKey();
  }

  private getTotalAvailableSpins(): number {
    return (this.hasFreeSpinToday() ? 1 : 0) + this.save.extraSpins;
  }

  private isDailyGiftAvailable(): boolean {
    return this.save.dailyGiftClaimedDate !== getLocalDateKey();
  }

  private getTotalAvailableMysteryGifts(): number {
    return (this.isDailyGiftAvailable() ? 1 : 0) + this.save.extraMysteryGifts;
  }

  private getActiveHomeThemeInfo(): { themeId: string; themeTitle: string } {
    const ip = this.save.inProgress;
    if (ip && ip.level === this.save.currentLevel && ip.themeTitle) {
      return {
        themeId: ip.themeId ?? `saved_${ip.level}`,
        themeTitle: ip.themeTitle,
      };
    }
    const theme = getThemeForLevel(this.save.currentLevel);
    return { themeId: theme.id, themeTitle: theme.title };
  }

  private applyActiveBackdrop(scene: BackdropSceneId, _persist = true): void {
    this.activeBackdropScene = scene;
    if (this.globalThemeBackdrop) {
      this.globalThemeBackdrop.innerHTML = '';
    }
    this.phoneFrame.classList.remove('is-dark-scene');
    this.screenHome.classList.remove('is-dark-scene');
    this.screenGame.classList.remove('is-dark-scene');
    this.screenMap.classList.remove('is-dark-scene');
    this.phoneFrame.classList.toggle('is-mystery-mode', this.isMysteryThemeMode);
    this.screenGame.classList.toggle('is-mystery-mode', this.isMysteryThemeMode);
  }

  private renderThemePickerStrip(): void {
    // Scenic background picker removed for clean minimal aesthetic
  }

  public selectThemeBackdrop(_sceneId: string): boolean {
    return false;
  }

  private applyHomeThemeBackdrop(): void {
    this.phoneFrame.classList.remove('is-mystery-mode', 'is-dark-scene');
    this.screenGame.classList.remove('is-mystery-mode', 'is-dark-scene');
    this.screenHome.classList.remove('is-dark-scene');
    this.screenMap.classList.remove('is-dark-scene');
    if (this.globalThemeBackdrop) {
      this.globalThemeBackdrop.innerHTML = '';
    }
    const info = this.getActiveHomeThemeInfo();
    if (this.homeThemeName) {
      const chapterNum = Math.max(1, Math.ceil(this.save.currentLevel / 20));
      this.homeThemeName.textContent = `CHAPTER ${chapterNum} • ${info.themeTitle.toUpperCase()}`;
    }
  }

  private applyPuzzleBackground(bg: PuzzleBackgroundInfo): void {
    const safeBg = bg ?? PUZZLE_BACKGROUNDS[0];
    this.activePuzzleBackground = safeBg;
    this.screenGame.classList.toggle('is-puzzle-bg-dark', safeBg.isDark);
    this.screenGame.classList.toggle('is-puzzle-bg-light', !safeBg.isDark);
    this.screenGame.dataset.puzzleBg = safeBg.id;

    const imgEl = this.puzzleBgImg;
    if (!imgEl) return;
    const currentSrc = imgEl.getAttribute('src') ?? '';
    if (imgEl.dataset.bgId === safeBg.id && currentSrc === safeBg.imageUrl && imgEl.complete && imgEl.naturalWidth > 0) {
      return;
    }
    imgEl.dataset.bgId = safeBg.id;
    imgEl.onerror = () => {
      if (imgEl.getAttribute('src') !== PUZZLE_BACKGROUNDS[0].imageUrl) {
        imgEl.src = PUZZLE_BACKGROUNDS[0].imageUrl;
      }
    };

    if (!currentSrc) {
      imgEl.src = safeBg.imageUrl;
      return;
    }

    const preload = new Image();
    preload.decoding = 'async';
    const commit = (): void => {
      if (imgEl.dataset.bgId !== safeBg.id) return;
      imgEl.src = safeBg.imageUrl;
    };
    preload.onload = commit;
    preload.onerror = () => {
      if (imgEl.dataset.bgId !== safeBg.id) return;
      imgEl.src = PUZZLE_BACKGROUNDS[0].imageUrl;
    };
    preload.src = safeBg.imageUrl;
    if (preload.complete && preload.naturalWidth > 0) {
      commit();
    }
  }

  private applyGameThemeBackdrop(
    themeId: string,
    _themeTitle: string,
    _isResuming = false,
  ): void {
    this.applyActiveBackdrop(this.isMysteryThemeMode ? 'mystery' : 'beach', false);

    let chosen: PuzzleBackgroundInfo;
    if (this.isDailyChallengeMode) {
      const todayKey = getLocalDateKey();
      chosen = pickPuzzleBackgroundForKey(`daily-${todayKey}-${themeId}`);
    } else if (this.isMysteryThemeMode) {
      chosen = pickPuzzleBackgroundForLevel(1001 + this.save.mysteryThemeCompletedCount);
    } else {
      const levelNum = this.levelData?.config.level ?? this.save.currentLevel;
      chosen = pickPuzzleBackgroundForLevel(levelNum);
    }
    this.applyPuzzleBackground(chosen);
  }

  private refreshHomeFeatureDock(): void {
    const unlocked = this.isDailyChallengeUnlocked();
    const doneToday = this.isDailyChallengeCompletedToday();
    const dailyReady = unlocked && !doneToday;

    // 1. Daily Challenge (Home pill + Activities Hub card)
    if (this.btnDailyChallenge) {
      this.btnDailyChallenge.classList.toggle('is-locked', !unlocked);
      this.btnDailyChallenge.classList.toggle('is-done', unlocked && doneToday);
    }
    if (this.dailyChallengeDot) {
      this.dailyChallengeDot.hidden = !dailyReady;
    }
    if (this.btnActivitiesDaily) {
      this.btnActivitiesDaily.classList.toggle('is-locked', !unlocked);
      this.btnActivitiesDaily.classList.toggle('is-done', unlocked && doneToday);
    }
    if (this.activitiesDailyDot) {
      this.activitiesDailyDot.hidden = !dailyReady;
    }
    if (this.dailyChallengeIco && this.dailyChallengeSub) {
      if (!unlocked) {
        this.dailyChallengeIco.textContent = '🔒';
        this.dailyChallengeSub.textContent = `Unlocks Lv. ${DAILY_CHALLENGE_UNLOCK_LEVEL}`;
      } else if (doneToday) {
        this.dailyChallengeIco.textContent = '✅';
        this.dailyChallengeSub.textContent = 'Done Today';
      } else {
        this.dailyChallengeIco.textContent = '📅';
        this.dailyChallengeSub.textContent = 'Play Today!';
      }
    }

    // 2. Spin Wheel
    const spins = this.getTotalAvailableSpins();
    const hasFree = this.hasFreeSpinToday();
    if (this.spinWheelSub && this.spinWheelDot) {
      this.spinWheelDot.hidden = spins <= 0;
      if (hasFree && this.save.extraSpins > 0) {
        this.spinWheelSub.textContent = `${spins} Spins ready!`;
      } else if (hasFree) {
        this.spinWheelSub.textContent = '1 Free Spin ready!';
      } else if (this.save.extraSpins > 0) {
        this.spinWheelSub.textContent = `${this.save.extraSpins} Extra Spin${this.save.extraSpins === 1 ? '' : 's'}`;
      } else {
        this.spinWheelSub.textContent = 'Watch Ad for +1 Spin';
      }
    }

    // 3. Pastel Blue Mystery Gift (Free Daily + Purchased Packs)
    const totalGifts = this.getTotalAvailableMysteryGifts();
    if (this.mysteryGiftSub && this.mysteryGiftDot && this.btnMysteryGift) {
      this.mysteryGiftDot.hidden = totalGifts <= 0;
      this.btnMysteryGift.classList.toggle('is-done', totalGifts <= 0);
      if (totalGifts > 1) {
        this.mysteryGiftSub.textContent = `${totalGifts} Mystery Gifts ready!`;
      } else if (totalGifts === 1) {
        this.mysteryGiftSub.textContent = 'Pick 1 of 3 pastel blue boxes';
      } else {
        this.mysteryGiftSub.textContent = 'Claimed Today ✓ • Buy More';
      }
    }

    // 4. Separate Mystery Theme Category subtitle
    const doneMystery = this.save.mysteryThemeCompletedCount;
    if (this.homeMysterySub) {
      this.homeMysterySub.textContent =
        doneMystery > 0
          ? `Enchanted Mode • ${doneMystery} Played`
          : 'Separate Enchanted Mode';
    }
    if (this.activitiesMysterySub) {
      this.activitiesMysterySub.textContent =
        doneMystery > 0
          ? `Separate Enchanted Mode • ${doneMystery} Played`
          : 'Separate Enchanted Mode • 8×8';
    }

    // 5. Bottom Nav ACTIVITIES notification dot
    const streakClaimable =
      this.save.levelsCompletedToday >= DAILY_GOAL_LEVELS && !this.save.dailyRewardClaimedToday;
    if (this.activitiesNavDot) {
      this.activitiesNavDot.hidden = !(spins > 0 || totalGifts > 0 || streakClaimable || dailyReady);
    }
  }

  private renderSpinWheelSvg(): void {
    const cx = 130;
    const cy = 130;
    const r = 116;
    const count = SPIN_WEDGES.length;
    const sliceDeg = 360 / count;
    const parts: string[] = [];

    // Outer decorative gold ring
    parts.push(`<circle cx="${cx}" cy="${cy}" r="126" fill="#F6C34A" stroke="#C98A1A" stroke-width="4"/>`);

    SPIN_WEDGES.forEach((wedge, i) => {
      // Wedge 0 centered at top (-90deg)
      const startDeg = -90 - sliceDeg / 2 + i * sliceDeg;
      const endDeg = startDeg + sliceDeg;
      const startRad = (startDeg * Math.PI) / 180;
      const endRad = (endDeg * Math.PI) / 180;
      const x1 = cx + r * Math.cos(startRad);
      const y1 = cy + r * Math.sin(startRad);
      const x2 = cx + r * Math.cos(endRad);
      const y2 = cy + r * Math.sin(endRad);

      parts.push(
        `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${wedge.color}" stroke="#FFFFFF" stroke-width="2"/>`,
      );

      const midDeg = startDeg + sliceDeg / 2;
      const midRad = (midDeg * Math.PI) / 180;
      const tx = cx + r * 0.65 * Math.cos(midRad);
      const ty = cy + r * 0.65 * Math.sin(midRad);
      const textRotate = midDeg + 90;

      parts.push(
        `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" fill="${wedge.text}" font-family="VarelaRound, sans-serif" font-size="11.5" font-weight="800" text-anchor="middle" dominant-baseline="central" transform="rotate(${textRotate.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)})">${wedge.short}</text>`,
      );
    });

    // Rim pegs
    for (let i = 0; i < count; i++) {
      const deg = -90 - sliceDeg / 2 + i * sliceDeg;
      const rad = (deg * Math.PI) / 180;
      const px = cx + 121 * Math.cos(rad);
      const py = cy + 121 * Math.sin(rad);
      parts.push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.2" fill="#FFFDF4" stroke="#B67812" stroke-width="1"/>`);
    }

    this.spinWheelSvg.innerHTML = parts.join('');
  }

  private refreshSpinModalUI(): void {
    const spins = this.getTotalAvailableSpins();
    const hasFree = this.hasFreeSpinToday();

    if (this.isSpinning) {
      this.spinStatusSub.textContent = 'Spinning the wheel… Good luck! ✨';
      this.btnSpinNow.disabled = true;
      this.btnSpinNow.textContent = 'SPINNING…';
      this.btnSpinAd.disabled = true;
      return;
    }

    if (hasFree && this.save.extraSpins > 0) {
      this.spinStatusSub.textContent = `1 Free Daily Spin + ${this.save.extraSpins} Extra Spin${this.save.extraSpins === 1 ? '' : 's'} ready!`;
      this.btnSpinNow.disabled = false;
      this.btnSpinNow.textContent = `🎡 SPIN FREE! (${spins} left)`;
    } else if (hasFree) {
      this.spinStatusSub.textContent = '1 Free Daily Spin ready!';
      this.btnSpinNow.disabled = false;
      this.btnSpinNow.textContent = '🎡 SPIN FREE!';
    } else if (this.save.extraSpins > 0) {
      this.spinStatusSub.textContent = `${this.save.extraSpins} Extra Spin${this.save.extraSpins === 1 ? '' : 's'} available!`;
      this.btnSpinNow.disabled = false;
      this.btnSpinNow.textContent = `🎡 SPIN NOW (${this.save.extraSpins} left)`;
    } else {
      this.spinStatusSub.textContent = 'Free daily spin used! Watch an ad for +1 Spin or come back tomorrow.';
      this.btnSpinNow.disabled = true;
      this.btnSpinNow.textContent = 'No Spins Left';
    }
    this.btnSpinAd.disabled = false;
  }

  private openSpinWheelModal(): void {
    this.spinResultBanner.hidden = true;
    this.refreshSpinModalUI();
    this.openModal(this.modalSpin);
    this.triggerCardAnimation(this.modalSpin);
  }

  private executeSpinWheel(): void {
    if (this.isSpinning || this.adActive || !this.modalAd.hidden || this.getTotalAvailableSpins() <= 0) {
      if (!this.isSpinning && !this.adActive && this.modalAd.hidden) {
        this.audio.playMiss();
        this.showToast('No spins left! Watch a short ad for +1 Spin 🎬');
      }
      return;
    }

    if (this.hasFreeSpinToday()) {
      this.save.freeSpinUsedDate = getLocalDateKey();
    } else {
      this.save.extraSpins = Math.max(0, this.save.extraSpins - 1);
    }
    this.saveNow();

    this.isSpinning = true;
    this.spinResultBanner.hidden = true;
    this.refreshSpinModalUI();
    this.refreshHomeFeatureDock();

    const winIdx = Math.floor(Math.random() * SPIN_WEDGES.length);
    const sliceDeg = 360 / SPIN_WEDGES.length;
    // Rotate wheel so winning wedge index lands under the top pointer (0 deg)
    const targetMod = (360 - winIdx * sliceDeg) % 360;
    const currentMod = ((this.wheelRotationDeg % 360) + 360) % 360;
    let delta = targetMod - currentMod;
    if (delta < 0) delta += 360;
    const jitter = (Math.random() - 0.5) * (sliceDeg * 0.48);
    this.wheelRotationDeg += 360 * 5 + delta + jitter;

    this.spinWheelRotor.style.transition = 'transform 3.3s cubic-bezier(0.14, 0.84, 0.22, 1)';
    this.spinWheelRotor.style.transform = `rotate(${this.wheelRotationDeg.toFixed(2)}deg)`;

    let tickCount = 0;
    window.clearInterval(this.spinTickInterval);
    this.spinTickInterval = window.setInterval(() => {
      tickCount++;
      this.audio.playMarimbaStep(tickCount % 7);
      if (tickCount >= 18) {
        window.clearInterval(this.spinTickInterval);
        this.spinTickInterval = 0;
      }
    }, 155);

    window.clearTimeout(this.spinTimer);
    this.spinTimer = window.setTimeout(() => {
      this.spinTimer = 0;
      window.clearInterval(this.spinTickInterval);
      this.spinTickInterval = 0;
      this.isSpinning = false;
      this.grantSpinWheelReward(SPIN_WEDGES[winIdx]);
    }, 3380);
  }

  private grantSpinWheelReward(wedge: SpinWedge): void {
    let icon = '🎉';
    let title = '';
    let desc = '';
    let coinsWon = 0;
    let gemsWon = 0;

    if (wedge.kind === 'gems') {
      gemsWon = 50;
      this.save.gems += gemsWon;
      icon = '💎';
      title = '+50 Red Gems!';
      desc = 'Sparkling red gems added to your pouch.';
    } else if (wedge.kind === 'coins') {
      coinsWon = 50;
      this.save.coins += coinsWon;
      icon = '🪙';
      title = '+50 Gold Coins!';
      desc = 'Golden coins added to your pouch.';
    } else if (wedge.kind === 'mystery_theme') {
      this.save.mysteryThemeLevelsLeft += 1;
      gemsWon = 15;
      this.save.gems += gemsWon;
      icon = '🌌';
      title = 'Mystery Theme Bonus (+15 Gems)!';
      desc = 'Play the standalone Mystery Theme mode from Home or Activities!';
    } else {
      // Mystery Gift: award +1 Pastel Blue Mystery Gift box to open in the Mystery Gift Room
      this.save.extraMysteryGifts += 1;
      icon = '🎁';
      title = '+1 Mystery Gift!';
      desc = 'Visit the Pastel Blue Mystery Gift Room to unwrap your prize!';
    }

    this.spinResultIco.textContent = icon;
    this.spinResultTitle.textContent = title;
    this.spinResultDesc.textContent = desc;
    this.spinResultBanner.hidden = false;

    this.audio.playLevelComplete();
    this.fx.celebrateConfetti();
    triggerHaptic([18, 28, 24], this.save.settings.hapticsEnabled);
    this.refreshCoinDisplays();
    this.refreshSpinModalUI();
    this.refreshHomeFeatureDock();
    this.saveNow();
    this.syncWindowHandleState();
    if (coinsWon > 0 || gemsWon > 0) {
      this.showCongratsPopup({
        heading: 'SPIN WHEEL REWARD!',
        coins: coinsWon,
        gems: gemsWon,
        stars: 3,
        note: desc,
      });
    } else {
      this.showToast(`${icon} ${title}`);
    }
  }

  private watchAdForExtraSpin(): void {
    if (this.adActive || !this.modalAd.hidden || this.isSpinning) return;
    window.AdMobHooks?.showRewardedAd(
      (rewarded) => {
        if (!rewarded) return;
        this.save.extraSpins += 1;
        this.audio.playSparkle();
        this.fx.celebrateConfetti();
        triggerHaptic(16, this.save.settings.hapticsEnabled);
        this.refreshSpinModalUI();
        this.refreshHomeFeatureDock();
        this.saveNow();
        this.syncWindowHandleState();
        this.showToast('🎡 +1 Extra Spin earned!');
      },
      'Free +1 Spin Wheel Ticket',
      true,
    );
  }

  public openMysteryGiftRoom(): void {
    this.hasNavigated = true;
    if (this.screen !== 'giftroom' && this.screen !== 'shop') {
      this.previousScreenBeforeOverlay = this.screen;
    }
    window.clearTimeout(this.giftBurstTimer);
    window.clearTimeout(this.giftUnpickedTimer);
    window.clearTimeout(this.giftCongratsTimer);
    this.giftBurstTimer = 0;
    this.giftUnpickedTimer = 0;
    this.giftCongratsTimer = 0;
    this.giftRevealLocked = false;
    this.closeAllModals();
    this.refreshCoinDisplays();
    this.giftBurstFlash.classList.remove('is-flashing');
    this.giftRoomBackBtn.disabled = false;
    this.giftRoomBackBtn.style.opacity = '';

    const totalGifts = this.getTotalAvailableMysteryGifts();
    const boxes = this.giftBoxesRow.querySelectorAll<HTMLButtonElement>('.room-gift-btn');
    this.giftBoxesRow.classList.remove('has-selection');

    if (this.giftRoomBadge) {
      this.giftRoomBadge.textContent =
        totalGifts > 0
          ? `${totalGifts} MYSTERY GIFT${totalGifts === 1 ? '' : 'S'} READY`
          : 'PASTEL BLUE ROOM';
    }

    if (totalGifts > 0) {
      this.giftModalSub.textContent =
        totalGifts > 1
          ? `You have ${totalGifts} Mystery Gifts! Tap any pastel blue box to unwrap!`
          : 'Pick 1 of the 3 pastel blue boxes to reveal your surprise reward!';
      this.giftRewardShowcase.hidden = true;
      this.giftRewardShowcase.classList.remove('is-popping-out');
      this.btnGiftCollect.hidden = true;

      boxes.forEach((box) => {
        box.disabled = false;
        box.classList.remove(
          'is-suspense',
          'is-burst-open',
          'is-stepping-back',
          'is-unpicked-revealed',
          'is-already-claimed',
        );
        const mini = box.querySelector<HTMLElement>('.room-box-mini-reward');
        if (mini) {
          mini.hidden = true;
          mini.textContent = '';
        }
      });
    } else {
      this.giftModalSub.textContent = 'Today’s free Mystery Gift is claimed! Grab another box below.';
      this.giftRewardEmblem.textContent = '🎁';
      this.giftResultTitle.textContent = this.save.dailyGiftLastReward
        ? `Last Reward: ${this.save.dailyGiftLastReward}`
        : 'Today’s Gift Claimed ✓';
      this.giftResultDesc.textContent = 'Come back tomorrow — or unwrap 1 or 2 more pastel blue boxes below!';
      this.giftRewardShowcase.hidden = false;
      this.giftRewardShowcase.classList.remove('is-popping-out');
      this.btnGiftCollect.textContent = 'BACK TO HOME';
      this.btnGiftCollect.hidden = false;

      boxes.forEach((box) => {
        box.disabled = true;
        box.classList.remove('is-suspense', 'is-burst-open', 'is-stepping-back');
        box.classList.add('is-already-claimed');
      });
    }

    this.showScreen('giftroom');
  }

  private leaveMysteryGiftRoom(): void {
    window.clearTimeout(this.giftBurstTimer);
    window.clearTimeout(this.giftUnpickedTimer);
    window.clearTimeout(this.giftCongratsTimer);
    this.giftBurstTimer = 0;
    this.giftUnpickedTimer = 0;
    this.giftCongratsTimer = 0;
    this.giftRevealLocked = false;
    this.refreshHomeUI();
    const dest =
      this.previousScreenBeforeOverlay === 'playing' ||
      this.previousScreenBeforeOverlay === 'levelmap'
        ? this.previousScreenBeforeOverlay
        : 'title';
    this.showScreen(dest);
  }

  private handlePickMysteryBox(chosenIdx: number): void {
    if (this.getTotalAvailableMysteryGifts() <= 0 || this.giftRevealLocked) return;
    this.giftRevealLocked = true;
    this.giftRoomBackBtn.disabled = true;
    this.giftRoomBackBtn.style.opacity = '0.35';

    const coinOptions = [50, 75, 100];
    const gemOptions = [15, 25, 40];
    const spinOptions = [1, 2];

    const coinAmt = coinOptions[Math.floor(Math.random() * coinOptions.length)];
    const gemAmt = gemOptions[Math.floor(Math.random() * gemOptions.length)];
    const spinAmt = spinOptions[Math.floor(Math.random() * spinOptions.length)];

    const pool = [
      {
        kind: 'coins' as const,
        amount: coinAmt,
        emblem: '🪙',
        short: `+${coinAmt} 🪙`,
        label: `+${coinAmt} Gold Coins`,
        desc: 'Shiny gold coins added to your balance!',
        tint: '#FFE082',
      },
      {
        kind: 'gems' as const,
        amount: gemAmt,
        emblem: '💎',
        short: `+${gemAmt} 💎`,
        label: `+${gemAmt} Red Gems`,
        desc: 'Sparkling red gems added to your balance!',
        tint: '#FF8FAB',
      },
      {
        kind: 'spins' as const,
        amount: spinAmt,
        emblem: '🎡',
        short: `+${spinAmt} 🎡`,
        label: `+${spinAmt} Bonus Spin${spinAmt === 1 ? '' : 's'}`,
        desc: 'Extra Lucky Spin ready on the wheel!',
        tint: '#78E0B5',
      },
    ];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const won = pool[chosenIdx];
    const boxes = this.giftBoxesRow.querySelectorAll<HTMLButtonElement>('.room-gift-btn');
    this.giftBoxesRow.classList.add('has-selection');

    // Phase 1: Other two boxes step back; chosen pastel blue box shakes, swells & glows
    this.giftModalSub.textContent = 'Unwrapping your Mystery Gift…';
    boxes.forEach((box, idx) => {
      box.disabled = true;
      if (idx === chosenIdx) {
        box.classList.add('is-suspense');
      } else {
        box.classList.add('is-stepping-back');
      }
    });

    this.audio.playGiftSuspense();
    triggerHaptic([12, 120, 14, 100, 16, 80, 20], this.save.settings.hapticsEnabled);

    // Phase 2: Sudden burst open with particle explosion & floating reward pop-out
    this.giftBurstTimer = window.setTimeout(() => {
      this.giftBurstTimer = 0;
      if (this.screen !== 'giftroom') return;

      // Consume free daily gift first, otherwise decrement purchased extraMysteryGifts
      if (this.isDailyGiftAvailable()) {
        this.save.dailyGiftClaimedDate = getLocalDateKey();
      } else {
        this.save.extraMysteryGifts = Math.max(0, this.save.extraMysteryGifts - 1);
      }

      // Credit reward & persist immediately
      if (won.kind === 'coins') {
        this.save.coins += won.amount;
      } else if (won.kind === 'gems') {
        this.save.gems += won.amount;
      } else {
        this.save.extraSpins += won.amount;
      }
      this.save.dailyGiftLastReward = won.label;

      const chosenBox = boxes[chosenIdx];
      chosenBox?.classList.remove('is-suspense');
      chosenBox?.classList.add('is-burst-open');

      // Bright stage flash
      this.giftBurstFlash.classList.remove('is-flashing');
      void this.giftBurstFlash.offsetWidth;
      this.giftBurstFlash.classList.add('is-flashing');

      // Realistic confetti, star, and sparkle burst from exact box location
      const frameRect = this.phoneFrame.getBoundingClientRect();
      const boxRect = chosenBox?.getBoundingClientRect();
      const cx =
        boxRect && boxRect.width > 0
          ? boxRect.left - frameRect.left + boxRect.width * 0.5
          : frameRect.width * 0.5;
      const cy =
        boxRect && boxRect.height > 0
          ? boxRect.top - frameRect.top + boxRect.height * 0.35
          : frameRect.height * 0.5;
      this.fx.burstAt(cx, cy, 28, won.tint);
      this.fx.burstHeartsAndStars(cx, cy - 12, 22);
      this.fx.celebrateConfetti();

      // Pop reward out & float up
      this.giftRewardEmblem.textContent = won.emblem;
      this.giftResultTitle.textContent = won.label;
      this.giftResultDesc.textContent = won.desc;
      this.giftRewardShowcase.hidden = false;
      this.giftRewardShowcase.classList.remove('is-popping-out');
      void this.giftRewardShowcase.offsetWidth;
      this.giftRewardShowcase.classList.add('is-popping-out');

      this.giftModalSub.textContent = 'Pastel blue surprise unwrapped!';

      this.audio.playGiftBurst();
      triggerHaptic([24, 36, 30], this.save.settings.hapticsEnabled);
      this.refreshCoinDisplays();
      this.refreshHomeFeatureDock();
      this.saveNow();
      this.syncWindowHandleState();

      if (won.kind === 'coins' || won.kind === 'gems') {
        window.clearTimeout(this.giftCongratsTimer);
        this.giftCongratsTimer = window.setTimeout(() => {
          this.giftCongratsTimer = 0;
          if (this.screen !== 'giftroom') return;
          this.showCongratsPopup({
            heading: 'MYSTERY GIFT REWARD!',
            coins: won.kind === 'coins' ? won.amount : 0,
            gems: won.kind === 'gems' ? won.amount : 0,
            stars: 3,
            note: won.desc,
          });
        }, 580);
      }

      // Reveal what was inside the other two boxes & unlock Collect / Open Next
      this.giftUnpickedTimer = window.setTimeout(() => {
        this.giftUnpickedTimer = 0;
        if (this.screen !== 'giftroom') return;
        boxes.forEach((box, idx) => {
          if (idx !== chosenIdx) {
            box.classList.add('is-unpicked-revealed');
            const mini = box.querySelector<HTMLElement>('.room-box-mini-reward');
            if (mini) {
              mini.textContent = pool[idx].short;
              mini.hidden = false;
            }
          }
        });
        const remaining = this.getTotalAvailableMysteryGifts();
        if (this.giftRoomBadge) {
          this.giftRoomBadge.textContent =
            remaining > 0
              ? `${remaining} MYSTERY GIFT${remaining === 1 ? '' : 'S'} LEFT`
              : 'PASTEL BLUE ROOM';
        }
        this.giftRevealLocked = false;
        this.giftRoomBackBtn.disabled = false;
        this.giftRoomBackBtn.style.opacity = '';
        this.btnGiftCollect.textContent =
          remaining > 0 ? `OPEN NEXT GIFT ✨ (${remaining} left)` : 'COLLECT & CONTINUE ✨';
        this.btnGiftCollect.hidden = false;
      }, 420);
    }, 1250);
  }

  public startDailyChallenge(): boolean {
    if (!this.isDailyChallengeUnlocked()) {
      return false;
    }
    this.hasNavigated = true;
    this.isDailyChallengeMode = true;
    this.isMysteryThemeMode = false;
    this.returnHomeAfterComplete = false;
    this.playableTutorialActive = false;
    this.playableTutorialIsFirstLaunch = false;
    this.playableTutorialSavedResumeLevel = null;
    this.hidePlayableTutorialOverlay();
    this.setFtueHudLocked(false);
    this.clearPendingTimers();
    this.closeAllModals();
    this.fx.clear();
    this.fireflies?.clear();
    this.gridView.resetDrag();

    const today = getLocalDateKey();
    this.levelData = generateDailyChallenge(today);

    this.activeLayer = 1;
    this.zappedCells.clear();
    this.zapUsesThisLevel = 0;
    this.spotlightCells.clear();
    this.poppedCells.clear();
    this.elapsedSec = 0;
    this.hintsUsedThisLevel = 0;
    this.extraClueUnlocked = false;
    this.doubledCoinsThisLevel = false;

    this.visibleClueIds = [];
    this.focusedClueId = null;
    this.refillVisibleClueSlots();

    const cfg = this.levelData.config;
    this.gameLevelBadge.textContent = 'DAILY';
    this.gameThemeTitle.textContent = `DAILY: ${this.levelData.themeTitle}`;
    this.triggerElementPop(this.gameThemeTitle, 'is-theme-pop');
    this.gameGridTag.textContent = `${cfg.gridSize}×${cfg.gridSize}`;
    if (this.gameBearImg) this.gameBearImg.src = 'assets/sprites/bear_sleep.png';
    this.applyGameThemeBackdrop(this.levelData.themeId, this.levelData.themeTitle);
    this.refreshCoinDisplays();
    this.refreshHintBadges();
    this.updateWordsCounter();
    this.renderClues(true);
    this.updateLayerBadge();

    this.showScreen('playing');

    const layerWords = this.levelData.words.filter((w) => w.layer === this.activeLayer);
    this.gridView.renderGrid(
      this.levelData.grid,
      layerWords,
      this.zappedCells,
      this.spotlightCells,
      this.poppedCells,
      true,
    );

    this.startTimer();
    this.syncWindowHandleState();
    return true;
  }

  public startMysteryThemeMode(): boolean {
    this.hasNavigated = true;
    this.isDailyChallengeMode = false;
    this.isMysteryThemeMode = true;
    this.returnHomeAfterComplete = false;
    this.playableTutorialActive = false;
    this.playableTutorialIsFirstLaunch = false;
    this.playableTutorialSavedResumeLevel = null;
    this.hidePlayableTutorialOverlay();
    this.setFtueHudLocked(false);
    this.clearPendingTimers();
    this.closeAllModals();
    this.fx.clear();
    this.fireflies?.clear();
    this.gridView.resetDrag();

    this.levelData = generateMysteryThemeLevel(this.save.mysteryThemeCompletedCount);

    this.activeLayer = 1;
    this.zappedCells.clear();
    this.zapUsesThisLevel = 0;
    this.spotlightCells.clear();
    this.poppedCells.clear();
    this.elapsedSec = 0;
    this.hintsUsedThisLevel = 0;
    this.extraClueUnlocked = false;
    this.doubledCoinsThisLevel = false;

    this.visibleClueIds = [];
    this.focusedClueId = null;
    this.refillVisibleClueSlots();

    const cfg = this.levelData.config;
    this.gameLevelBadge.textContent = 'MYSTERY';
    this.gameThemeTitle.textContent = `✨ ${this.levelData.themeTitle}`;
    this.triggerElementPop(this.gameThemeTitle, 'is-theme-pop');
    this.gameGridTag.textContent = `${cfg.gridSize}×${cfg.gridSize}`;
    if (this.gameBearImg) this.gameBearImg.src = 'assets/sprites/bear_sleep.png';
    this.applyGameThemeBackdrop(this.levelData.themeId, this.levelData.themeTitle);
    this.refreshCoinDisplays();
    this.refreshHintBadges();
    this.updateWordsCounter();
    this.renderClues(true);
    this.updateLayerBadge();

    this.showScreen('playing');

    const layerWords = this.levelData.words.filter((w) => w.layer === this.activeLayer);
    this.gridView.renderGrid(
      this.levelData.grid,
      layerWords,
      this.zappedCells,
      this.spotlightCells,
      this.poppedCells,
      true,
    );

    this.startTimer();
    this.syncWindowHandleState();
    return true;
  }

  private refreshRemoveAdsButton(): void {
    if (this.save.adsRemoved) {
      this.btnRemoveAds.classList.add('is-owned');
      this.removeAdsLabel.textContent = 'Active';
    } else {
      this.btnRemoveAds.classList.remove('is-owned');
      this.removeAdsLabel.textContent = '$1.99';
    }
  }

  private refreshHomeUI(): void {
    this.refreshCoinDisplays();
    this.refreshDailyUI();
    this.refreshHomeFeatureDock();
    this.applyHomeThemeBackdrop();
    const ip = this.save.inProgress;
    if (ip && ip.level === this.save.currentLevel && ip.foundWordIds.length > 0) {
      const totalSaved = ip.words?.length ?? getLevelConfig(ip.level).wordCount;
      this.btnPlayLabel.textContent = `LEVEL ${ip.level} • ${ip.foundWordIds.length}/${totalSaved}`;
    } else {
      this.btnPlayLabel.textContent = `LEVEL ${this.save.currentLevel}`;
    }
    if (this.mCurrentLbl) this.mCurrentLbl.textContent = `LV. ${this.save.currentLevel}`;
    this.mNode100?.classList.toggle('is-done', this.save.highestUnlocked >= 100);
    this.mNode1000?.classList.toggle('is-done', this.save.highestUnlocked >= 1000);
    this.refreshRemoveAdsButton();
  }

  private showScreen(mode: ScreenMode): void {
    this.gridView.resetDrag();
    this.hideToast();
    this.phoneFrame.querySelectorAll('.floating-juice-pop').forEach((el) => el.remove());
    if (mode !== 'playing') {
      this.fireflies?.clear();
    }
    if (mode === 'title' || mode === 'levelmap' || mode === 'shop' || mode === 'giftroom') {
      this.clearPendingTimers();
      this.closeAllModals();
      if (mode !== 'giftroom') {
        this.fx.clear();
      }
      this.hidePlayableTutorialOverlay();
    }
    this.screen = mode;
    this.screenLoading.classList.toggle('is-active', mode === 'loading');
    this.screenHome.classList.toggle('is-active', mode === 'title');
    this.screenMap.classList.toggle('is-active', mode === 'levelmap');
    this.screenGame.classList.toggle('is-active', mode === 'playing' || mode === 'gameover');
    this.screenShop.classList.toggle('is-active', mode === 'shop');
    this.screenGiftRoom.classList.toggle('is-active', mode === 'giftroom');
    this.phoneFrame.classList.toggle(
      'is-gameplay-screen',
      mode === 'playing' || mode === 'gameover',
    );
    if (mode === 'playing') {
      requestAnimationFrame(() => this.gridView.redrawPills());
    }
    this.syncWindowHandleState();
  }

  private syncMapTierUI(tierIndex: number): void {
    const clampedIdx = Math.max(0, Math.min(TIER_RANGES.length - 1, tierIndex));
    this.selectedMapTier = clampedIdx;
    const tier = TIER_RANGES[clampedIdx] || TIER_RANGES[0];
    this.tierBannerName.textContent = tier.title;
    this.tierBannerDesc.textContent = tier.desc;

    document.querySelectorAll<HTMLButtonElement>('.tier-tab').forEach((btn) => {
      const active = Number(btn.dataset.tier) === clampedIdx;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  private getContinuousLevelCoord(lvl: number): {
    x: number;
    y: number;
    row: number;
    colIdx: number;
  } {
    const clamped = Math.max(1, Math.min(MAP_TOTAL_LEVELS, lvl));
    const idx = clamped - 1;
    const row = Math.floor(idx / MAP_COLS);
    const posInRow = idx % MAP_COLS;
    const colIdx = row % 2 === 0 ? posInRow : MAP_COLS - 1 - posInRow;
    return {
      x: MAP_COL_X[colIdx],
      y: MAP_TOP_PAD + row * MAP_ROW_STEP,
      row,
      colIdx,
    };
  }

  private getArcDistToLevel(lvl: number): number {
    const clamped = Math.max(1, Math.min(MAP_TOTAL_LEVELS, lvl));
    const idx = clamped - 1;
    const row = Math.floor(idx / MAP_COLS);
    const posInRow = idx % MAP_COLS;
    const fullRowLen = (MAP_COLS - 1) * MAP_COL_STEP + MAP_UTURN_ARC_LEN;
    return row * fullRowLen + posInRow * MAP_COL_STEP;
  }

  private buildContinuousRoadPathD(fromLvl: number, toLvl: number): string {
    const start = Math.max(1, Math.min(MAP_TOTAL_LEVELS, fromLvl));
    const end = Math.max(1, Math.min(MAP_TOTAL_LEVELS, toLvl));
    if (end <= start) return '';
    const p0 = this.getContinuousLevelCoord(start);
    let d = `M ${p0.x} ${p0.y}`;
    for (let lvl = start + 1; lvl <= end; lvl++) {
      const prev = this.getContinuousLevelCoord(lvl - 1);
      const curr = this.getContinuousLevelCoord(lvl);
      if (prev.row === curr.row) {
        d += ` L ${curr.x} ${curr.y}`;
      } else {
        // Smooth semicircular U-turn connecting consecutive rows with zero break
        const ctrlX =
          prev.row % 2 === 0
            ? MAP_COL_X[MAP_COLS - 1] + MAP_UTURN_CTRL_OFFSET
            : MAP_COL_X[0] - MAP_UTURN_CTRL_OFFSET;
        d += ` C ${ctrlX} ${prev.y} ${ctrlX} ${curr.y} ${curr.x} ${curr.y}`;
      }
    }
    return d;
  }

  private initContinuousMapDom(): void {
    if (this.mapSvgEl && this.mapNodesLayer && this.mapLevelGrid.contains(this.mapSvgEl)) {
      return;
    }
    this.mapLevelGrid.innerHTML = '';
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'map-path-svg');
    svg.setAttribute('aria-hidden', 'true');

    const nodesLayer = document.createElement('div');
    nodesLayer.className = 'map-nodes-layer';

    this.mapLevelGrid.appendChild(svg);
    this.mapLevelGrid.appendChild(nodesLayer);
    this.mapSvgEl = svg;
    this.mapNodesLayer = nodesLayer;
    this.mapRenderedRowStart = -1;
    this.mapRenderedRowEnd = -1;
  }

  private syncContinuousMapLayout(): void {
    const measuredW =
      this.mapLevelGrid.clientWidth ||
      Math.min(440, Math.max(300, (this.mapGridScroll.clientWidth || 360) - 4));
    this.mapBoardScale = measuredW / MAP_COORD_W;
    const totalCoordH = MAP_TOP_PAD + (MAP_TOTAL_ROWS - 1) * MAP_ROW_STEP + MAP_BOTTOM_PAD;
    this.mapLevelGrid.style.height = `${Math.round(totalCoordH * this.mapBoardScale)}px`;
  }

  private scrollMapToLevel(lvl: number, smooth: boolean, align: 'center' | 'top' = 'center'): void {
    const pt = this.getContinuousLevelCoord(lvl);
    const yPx = pt.y * this.mapBoardScale;
    const viewportH = this.mapGridScroll.clientHeight || 520;
    const targetTop =
      align === 'center'
        ? Math.max(0, yPx - viewportH * 0.5)
        : Math.max(0, yPx - MAP_TOP_PAD * this.mapBoardScale);
    this.mapGridScroll.scrollTo({
      top: targetTop,
      behavior: smooth ? 'smooth' : 'auto',
    });
  }

  private updateContinuousMapViewport(force = false): void {
    if (!this.mapSvgEl || !this.mapNodesLayer) return;
    const scale = this.mapBoardScale || 1;
    const scrollTop = this.mapGridScroll.scrollTop;
    const viewportH = this.mapGridScroll.clientHeight || 560;

    // Update active tier tab & banner based on viewport centre
    const centerYCoord = (scrollTop + viewportH * 0.42) / scale;
    const centerRow = Math.max(
      0,
      Math.min(MAP_TOTAL_ROWS - 1, Math.round((centerYCoord - MAP_TOP_PAD) / MAP_ROW_STEP)),
    );
    const centerLvl = centerRow * MAP_COLS + 1;
    const activeTierIdx = getLevelConfig(centerLvl).tierIndex;
    if (activeTierIdx !== this.selectedMapTier) {
      this.syncMapTierUI(activeTierIdx);
    }

    // Compute visible row window with overscan buffer for smooth 60fps scrolling
    const overscan = 4;
    const rawStart = Math.floor((scrollTop / scale - MAP_TOP_PAD) / MAP_ROW_STEP) - overscan;
    const rawEnd = Math.ceil(((scrollTop + viewportH) / scale - MAP_TOP_PAD) / MAP_ROW_STEP) + overscan;
    const startRow = Math.max(0, rawStart);
    const endRow = Math.min(MAP_TOTAL_ROWS - 1, rawEnd);

    if (!force && startRow === this.mapRenderedRowStart && endRow === this.mapRenderedRowEnd) {
      return;
    }

    this.mapRenderedRowStart = startRow;
    this.mapRenderedRowEnd = endRow;
    this.renderContinuousMapSlice(startRow, endRow);
  }

  private renderContinuousMapSlice(startRow: number, endRow: number): void {
    if (!this.mapSvgEl || !this.mapNodesLayer) return;
    const scale = this.mapBoardScale || 1;

    const sliceStartLvl = startRow * MAP_COLS + 1;
    const sliceEndLvl = Math.min(MAP_TOTAL_LEVELS, (endRow + 1) * MAP_COLS);

    // Extend the SVG road by 1 level above & below so connecting U-turns are never clipped
    const pathStartLvl = Math.max(1, sliceStartLvl - 1);
    const pathEndLvl = Math.min(MAP_TOTAL_LEVELS, sliceEndLvl + 1);

    const svgTopRow = Math.max(0, startRow - 1);
    const svgBottomRow = Math.min(MAP_TOTAL_ROWS - 1, endRow + 1);
    const svgTopCoord = Math.max(0, MAP_TOP_PAD + svgTopRow * MAP_ROW_STEP - 26);
    const svgBottomCoord = MAP_TOP_PAD + svgBottomRow * MAP_ROW_STEP + 32;
    const svgHeightCoord = Math.max(1, svgBottomCoord - svgTopCoord);

    this.mapSvgEl.setAttribute('viewBox', `0 ${svgTopCoord} ${MAP_COORD_W} ${svgHeightCoord}`);
    this.mapSvgEl.style.top = `${svgTopCoord * scale}px`;
    this.mapSvgEl.style.height = `${svgHeightCoord * scale}px`;

    const fullPathD = this.buildContinuousRoadPathD(pathStartLvl, pathEndLvl);
    const unlockedEndLvl = Math.min(this.save.highestUnlocked, pathEndLvl);
    const unlockedPathD =
      unlockedEndLvl > pathStartLvl ? this.buildContinuousRoadPathD(pathStartLvl, unlockedEndLvl) : '';
    const dashOffset = -(this.getArcDistToLevel(pathStartLvl) % MAP_DASH_PERIOD);

    const svgNS = 'http://www.w3.org/2000/svg';
    const svgFrag = document.createDocumentFragment();
    const addPath = (
      d: string,
      stroke: string,
      width: number,
      dash?: string,
      opacity?: string,
      offset?: number,
    ) => {
      if (!d) return;
      const p = document.createElementNS(svgNS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', stroke);
      p.setAttribute('stroke-width', String(width));
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
      if (dash) p.setAttribute('stroke-dasharray', dash);
      if (offset !== undefined) p.setAttribute('stroke-dashoffset', offset.toFixed(2));
      if (opacity) p.setAttribute('opacity', opacity);
      svgFrag.appendChild(p);
    };

    // Base sandy cream-gold road + border
    addPath(fullPathD, '#D7C09D', 15);
    addPath(fullPathD, '#EBD8B9', 11.5);
    // Warm golden highlight along unlocked segment
    if (unlockedPathD) {
      addPath(unlockedPathD, '#E3B970', 14.5, undefined, '0.78');
      addPath(unlockedPathD, '#F4D89E', 11, undefined, '0.92');
    }
    // Crisp cream-white dashed stitch line down the centre (phase-locked across virtual slices)
    addPath(fullPathD, '#FFFDF7', 2, '4.5 5.5', '0.92', dashOffset);

    this.mapSvgEl.innerHTML = '';
    this.mapSvgEl.appendChild(svgFrag);

    const starSvgMarkup =
      '<svg viewBox="0 0 24 24" class="lvl-star-svg" aria-hidden="true">' +
      '<path d="M12 2.5l2.85 5.77 6.37.93-4.61 4.49 1.09 6.35L12 17.04 6.3 20.04l1.09-6.35-4.61-4.49 6.37-.93L12 2.5z" fill="#F7C644" stroke="#C88B1C" stroke-width="1.4" stroke-linejoin="round"/>' +
      '</svg>';

    const lockSvgMarkup =
      '<svg viewBox="0 0 24 24" class="lvl-lock-svg" aria-hidden="true">' +
      '<path d="M8 10V7.5a4 4 0 0 1 8 0V10" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>' +
      '<rect x="5.5" y="10" width="13" height="10.5" rx="2.8" fill="currentColor"/>' +
      '<circle cx="12" cy="15" r="1.4" fill="#FAF6F0"/>' +
      '</svg>';

    const nodesFrag = document.createDocumentFragment();
    for (let lvl = sliceStartLvl; lvl <= sliceEndLvl; lvl++) {
      const pt = this.getContinuousLevelCoord(lvl);
      const stars = this.save.starsByLevel[String(lvl)] || 0;
      const isUnlocked = lvl <= this.save.highestUnlocked;
      const isCurrent = lvl === this.save.currentLevel;
      const isMilestone = lvl % 20 === 0;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lvl-node';
      btn.dataset.level = String(lvl);
      if (lvl >= 1000) btn.classList.add('is-4digit');
      else if (lvl >= 100) btn.classList.add('is-3digit');

      if (stars > 0) btn.classList.add('is-completed');
      else if (isCurrent) btn.classList.add('is-current');
      else if (isUnlocked) btn.classList.add('is-open');
      else btn.classList.add('is-locked');

      if (isMilestone) btn.classList.add('is-milestone');

      btn.style.left = `${(pt.x / MAP_COORD_W) * 100}%`;
      btn.style.top = `${pt.y * scale}px`;
      btn.setAttribute(
        'aria-label',
        `Level ${lvl}${stars > 0 ? `, ${stars} stars` : isCurrent ? ', current level' : !isUnlocked ? ', locked' : ''}`,
      );

      if (isMilestone) {
        btn.insertAdjacentHTML(
          'beforeend',
          '<span class="lvl-milestone-sparkle sp-tl" aria-hidden="true">✦</span>' +
            '<span class="lvl-milestone-sparkle sp-tr" aria-hidden="true">✦</span>' +
            '<span class="lvl-milestone-sparkle sp-br" aria-hidden="true">✦</span>',
        );
      } else if (!isUnlocked) {
        const cornerNum = document.createElement('span');
        cornerNum.className = 'lvl-corner-num';
        cornerNum.setAttribute('aria-hidden', 'true');
        cornerNum.textContent = String(lvl);
        btn.appendChild(cornerNum);
      }

      const numSpan = document.createElement('span');
      numSpan.className = 'lvl-num';
      numSpan.textContent = String(lvl);
      btn.appendChild(numSpan);

      if (stars > 0) {
        const starsRow = document.createElement('span');
        starsRow.className = 'lvl-stars-row';
        starsRow.innerHTML = starSvgMarkup.repeat(Math.min(3, stars));
        btn.appendChild(starsRow);
      } else if (!isUnlocked) {
        const lockWrap = document.createElement('span');
        lockWrap.className = 'lvl-lock-icon';
        lockWrap.innerHTML = lockSvgMarkup;
        btn.appendChild(lockWrap);
      } else {
        const dot = document.createElement('span');
        dot.className = 'lvl-current-dot';
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
      }

      btn.addEventListener('click', () => {
        this.audio.unlock();
        if (!isUnlocked) {
          this.audio.playMiss();
          this.showToast(`Complete Level ${this.save.highestUnlocked} to unlock!`);
          return;
        }
        this.audio.playTap();
        this.startLevel(lvl);
      });

      nodesFrag.appendChild(btn);
    }

    this.mapNodesLayer.innerHTML = '';
    this.mapNodesLayer.appendChild(nodesFrag);
  }

  private openLevelMap(): void {
    this.hasNavigated = true;
    const cfg = getLevelConfig(this.save.currentLevel);
    this.refreshCoinDisplays();
    const unlocked = Math.max(1, Math.min(MAP_TOTAL_LEVELS, this.save.highestUnlocked));
    this.mapProgressSub.textContent = `${unlocked.toLocaleString('en-GB')} / 1,000 Unlocked`;
    if (this.mapProgressFill) {
      const pct = Math.max(4, Math.min(100, (unlocked / MAP_TOTAL_LEVELS) * 100));
      this.mapProgressFill.style.width = `${pct.toFixed(1)}%`;
    }
    this.renderThemePickerStrip();
    this.syncMapTierUI(cfg.tierIndex);
    this.showScreen('levelmap');
    this.initContinuousMapDom();
    this.syncContinuousMapLayout();
    this.scrollMapToLevel(this.save.currentLevel, false, 'center');
    this.updateContinuousMapViewport(true);

    requestAnimationFrame(() => {
      if (!this.screenMap.classList.contains('is-active')) return;
      this.syncContinuousMapLayout();
      this.scrollMapToLevel(this.save.currentLevel, false, 'center');
      this.updateContinuousMapViewport(true);
    });
  }

  public startLevel(levelNum: number, forceFreshTutorial = false): void {
    this.hasNavigated = true;
    this.isDailyChallengeMode = false;
    this.isMysteryThemeMode = false;
    this.returnHomeAfterComplete = false;
    if (!forceFreshTutorial) {
      this.playableTutorialActive = false;
      this.playableTutorialIsFirstLaunch = false;
      this.playableTutorialSavedResumeLevel = null;
      this.hidePlayableTutorialOverlay();
      this.setFtueHudLocked(false);
    }
    this.clearPendingTimers();
    this.closeAllModals();
    this.fx.clear();
    this.fireflies?.clear();
    this.gridView.resetDrag();

    const safeLevelNum = Number.isFinite(levelNum) ? Math.floor(levelNum) : 1;
    const clamped = Math.max(1, Math.min(1000, safeLevelNum));
    const savedIp = this.save.inProgress;
    const isResuming = !forceFreshTutorial && Boolean(savedIp && savedIp.level === clamped);
    this.currentRoundOffset = isResuming
      ? (savedIp?.roundOffset ?? 0)
      : this.save.completedRounds;

    if (!forceFreshTutorial || this.playableTutorialIsFirstLaunch) {
      this.save.currentLevel = clamped;
    }
    const cfgForLevel = getLevelConfig(clamped);
    const savedWordsAreForward = Boolean(
      savedIp?.words &&
        savedIp.words.length > 0 &&
        savedIp.words.every((w) => isForwardDirection(w.dir)),
    );
    if (
      isResuming &&
      savedIp?.grid &&
      savedIp.grid.length === cfgForLevel.gridSize &&
      savedWordsAreForward &&
      savedIp.words &&
      savedIp.themeTitle
    ) {
      this.levelData = {
        config: cfgForLevel,
        themeId: savedIp.themeId ?? `saved_${clamped}`,
        themeTitle: savedIp.themeTitle,
        grid: savedIp.grid.map((row) => [...row]),
        words: savedIp.words.map((w) => ({
          ...w,
          coords: w.coords.map((pt) => ({ ...pt })),
        })),
      };
    } else {
      this.levelData = generateLevel(clamped, {
        usedWords: new Set(this.save.usedWords),
        usedThemes: new Set(this.save.usedThemes),
        roundOffset: this.currentRoundOffset,
      });
    }

    this.activeLayer = 1;
    this.zappedCells.clear();
    this.zapUsesThisLevel = 0;
    this.spotlightCells.clear();
    this.poppedCells.clear();
    this.elapsedSec = 0;
    this.hintsUsedThisLevel = 0;
    this.extraClueUnlocked = false;
    this.doubledCoinsThisLevel = false;

    // Restore in-progress state if resuming the same level
    if (isResuming && savedIp) {
      const ip = savedIp;
      const foundSet = new Set(ip.foundWordIds);
      for (const w of this.levelData.words) {
        if (foundSet.has(w.id)) w.found = true;
      }

      // Guard against corrupted/stale save where all words are already marked found
      if (this.levelData.words.every((w) => w.found)) {
        for (const w of this.levelData.words) {
          w.found = false;
        }
        this.save.inProgress = null;
      } else {
        const gridSz = this.levelData.config.gridSize;
        const protectedUnfoundKeys = new Set<string>();
        for (const w of this.levelData.words) {
          if (!w.found) {
            for (const pt of w.coords) {
              protectedUnfoundKeys.add(`${pt.r},${pt.c}`);
            }
          }
        }
        const isInBoundsKey = (k: string): boolean => {
          const parts = k.split(',');
          if (parts.length !== 2) return false;
          const r = Number(parts[0]);
          const c = Number(parts[1]);
          return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < gridSz && c >= 0 && c < gridSz;
        };

        ip.zappedCells.forEach((k) => {
          if (isInBoundsKey(k) && !protectedUnfoundKeys.has(k)) {
            this.zappedCells.add(k);
          }
        });
        ip.spotlightCells?.forEach((k) => {
          if (isInBoundsKey(k)) {
            this.spotlightCells.add(k);
          }
        });
        const maxZaps = this.getMaxZapsForCurrentLevel();
        this.zapUsesThisLevel = Math.max(0, Math.min(maxZaps, ip.zapUsesThisLevel ?? 0));
        const maxHints = this.getMaxHintsForCurrentLevel();
        this.hintsUsedThisLevel = Math.max(
          0,
          maxHints !== null
            ? Math.min(maxHints, ip.hintsUsedThisLevel ?? 0)
            : (ip.hintsUsedThisLevel ?? 0),
        );
        this.elapsedSec = ip.elapsedSec;
        this.activeLayer = ip.activeLayer;
        this.extraClueUnlocked = ip.extraClueUnlocked;

        if (this.levelData.config.collapsingMode && this.activeLayer === 1) {
          for (const w of this.levelData.words) {
            if (w.layer === 1 && w.found) {
              this.markNonSharedCellsPopped(w);
            }
          }
        }
      }
    }

    this.visibleClueIds = [];
    this.focusedClueId = null;
    this.refillVisibleClueSlots();

    // Update top & clue UI
    const cfg = this.levelData.config;
    this.gameLevelBadge.textContent = `LV. ${cfg.level}`;
    this.gameThemeTitle.textContent = this.levelData.themeTitle;
    this.triggerElementPop(this.gameThemeTitle, 'is-theme-pop');
    this.gameGridTag.textContent = `${cfg.gridSize}×${cfg.gridSize}`;
    if (this.gameBearImg) this.gameBearImg.src = 'assets/sprites/bear_sleep.png';
    this.applyGameThemeBackdrop(this.levelData.themeId, this.levelData.themeTitle, isResuming);
    this.refreshCoinDisplays();
    this.refreshHintBadges();
    this.updateWordsCounter();
    this.renderClues(true);
    this.updateLayerBadge();

    this.showScreen('playing');

    const activeGrid =
      this.activeLayer === 2 && this.levelData.layer2Grid
        ? this.levelData.layer2Grid
        : this.levelData.grid;

    const layerWords = this.levelData.words.filter((w) => w.layer === this.activeLayer);
    this.gridView.renderGrid(
      activeGrid,
      layerWords,
      this.zappedCells,
      this.spotlightCells,
      this.poppedCells,
      true,
    );

    this.startTimer();
    this.saveNow();
    this.syncWindowHandleState();
  }

  private getMaxHintsForCurrentLevel(): number | null {
    return this.levelData?.config.maxHintsPerLevel ?? null;
  }

  private getMaxZapsForCurrentLevel(): number {
    return this.levelData?.config.maxZapsPerLevel ?? MAX_ZAP_DECOYS_PER_LEVEL;
  }

  private updateLayerBadge(): void {
    if (!this.levelData) return;
    if (this.levelData.config.collapsingMode) {
      this.layerBadgeEl.hidden = false;
      this.layerBadgeEl.textContent = `Wave ${this.activeLayer}/2 • Collapsing Grid`;
    } else {
      this.layerBadgeEl.hidden = true;
    }
  }

  private refreshHintBadges(): void {
    const maxHints = this.getMaxHintsForCurrentLevel();
    if (maxHints !== null) {
      const hintsRemaining = Math.max(0, maxHints - this.hintsUsedThisLevel);
      const hintLabel = `${hintsRemaining}/${maxHints}`;
      if (this.topHintBadge) this.topHintBadge.textContent = hintLabel;
      this.bottomHintTag.textContent = hintLabel;
      const hintExhausted = hintsRemaining === 0;
      this.btnHint.classList.toggle('is-exhausted', hintExhausted);
      this.btnHint.setAttribute('aria-disabled', hintExhausted ? 'true' : 'false');
    } else {
      const label = this.save.hints > 0 ? String(this.save.hints) : '🎬';
      if (this.topHintBadge) this.topHintBadge.textContent = label;
      this.bottomHintTag.textContent = label;
      this.btnHint.classList.remove('is-exhausted');
      this.btnHint.setAttribute('aria-disabled', 'false');
    }

    const maxZaps = this.getMaxZapsForCurrentLevel();
    if (maxZaps <= 0) {
      this.zapAdTag.textContent = 'Locked';
      this.btnZap.classList.add('is-exhausted', 'is-locked');
      this.btnZap.setAttribute('aria-disabled', 'true');
    } else {
      const zapRemaining = Math.max(0, maxZaps - this.zapUsesThisLevel);
      const exhausted = zapRemaining === 0;
      this.zapAdTag.textContent = `${zapRemaining}/${maxZaps}`;
      this.btnZap.classList.remove('is-locked');
      this.btnZap.classList.toggle('is-exhausted', exhausted);
      this.btnZap.setAttribute('aria-disabled', exhausted ? 'true' : 'false');
    }
  }

  private updateWordsCounter(): void {
    if (!this.levelData) return;
    const found = this.levelData.words.filter((w) => w.found).length;
    const total = this.levelData.words.length;
    this.gameWordsCounter.textContent = `${found} / ${total}`;
  }

  private getActiveLayerWords(): PlacedWord[] {
    if (!this.levelData) return [];
    return this.levelData.words.filter((w) => w.layer === this.activeLayer);
  }

  private refillVisibleClueSlots(): void {
    // Show all active themed target words in stable order
    const activeWords = this.getActiveLayerWords();
    this.visibleClueIds = activeWords.map((w) => w.id);
    if (
      this.focusedClueId !== null &&
      !activeWords.some((w) => w.id === this.focusedClueId && !w.found)
    ) {
      this.focusedClueId = null;
    }
  }

  private renderClues(rebuild = false, newlySolvedId: number | null = null): void {
    if (!this.levelData) return;
    const activeWords = this.getActiveLayerWords();
    const byId = new Map(activeWords.map((w) => [w.id, w]));

    const count = this.visibleClueIds.length;
    this.clueListEl.classList.toggle('is-dense', count > 6 && count < 12);
    this.clueListEl.classList.toggle('is-ultra-dense', count >= 12);

    const existingBtns = this.clueListEl.querySelectorAll<HTMLButtonElement>('.word-chip');
    const canPatchInPlace = !rebuild && existingBtns.length === this.visibleClueIds.length;

    if (canPatchInPlace) {
      this.visibleClueIds.forEach((id, idx) => {
        const w = byId.get(id);
        const pill = existingBtns[idx];
        if (!w || !pill) return;
        pill.classList.toggle('is-solved', w.found);
        pill.classList.toggle('is-focused', !w.found && this.focusedClueId === w.id);
        pill.disabled = w.found;
        if (newlySolvedId !== null && w.id === newlySolvedId) {
          this.triggerElementPop(pill, 'is-just-solved');
        }
      });
      return;
    }

    this.clueListEl.innerHTML = '';
    this.visibleClueIds.forEach((id) => {
      const w = byId.get(id);
      if (!w) return;
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'word-chip';
      if (w.found) {
        pill.classList.add('is-solved');
        pill.disabled = true;
      } else if (this.focusedClueId === w.id) {
        pill.classList.add('is-focused');
      }

      const txt = document.createElement('span');
      txt.className = 'word-chip-text';
      txt.textContent = w.word;
      pill.appendChild(txt);

      pill.addEventListener('click', () => {
        if (w.found || this.screen !== 'playing') return;
        this.audio.unlock();
        this.audio.playTap();
        this.focusedClueId = this.focusedClueId === w.id ? null : w.id;
        this.renderClues(false);
      });

      this.clueListEl.appendChild(pill);
    });
  }

  private handleWordAttempt(coords: GridCoord[], wordText: string): void {
    if (this.screen !== 'playing' || !this.levelData) return;
    if (coords.length < 2) {
      if (this.playableTutorialActive) {
        this.resumePlayableTutorialHand(450);
      }
      return;
    }
    const activeWords = this.getActiveLayerWords();

    let matched = activeWords.find((w) => {
      if (w.found) return false;
      if (w.word !== wordText) return false;
      return this.coordsMatchWord(coords, w.coords);
    });

    // Defense-in-depth: if the player swiped a valid forward straight line spelling an unfound target word, accept it
    if (!matched) {
      matched = activeWords.find((w) => !w.found && w.word === wordText);
    }

    if (!matched) {
      if (coords.length >= 3) {
        this.audio.playMiss();
      }
      if (this.playableTutorialActive) {
        this.resumePlayableTutorialHand(450);
      }
      return;
    }

    this.markWordFound(matched);
  }

  private coordsMatchWord(a: GridCoord[], b: GridCoord[]): boolean {
    if (a.length !== b.length) return false;
    return a.every((pt, i) => pt.r === b[i].r && pt.c === b[i].c);
  }

  private markWordFound(word: PlacedWord): void {
    if (!this.levelData || this.screen !== 'playing' || word.found) return;
    word.found = true;
    if (this.focusedClueId === word.id) {
      this.focusedClueId = null;
    }

    this.audio.playWordFound();
    triggerHaptic([16, 30, 20], this.save.settings.hapticsEnabled);
    this.cheerBear();

    // Award cozy coin bonus per found word and pop the coin counter
    this.save.coins += WORD_FIND_COIN_BONUS;
    this.refreshCoinDisplays();

    this.gridView.clearSpotlightsForWord(word.coords);
    this.gridView.bounceWord(word.coords);
    this.gridView.setFoundWords(this.getActiveLayerWords());

    // Emit star/leaf sparkle bursts along found word letters + floating +Coins popup
    const tint = PASTEL_PILL_COLORS[word.colorIndex % PASTEL_PILL_COLORS.length].solid;
    word.coords.forEach((pt, idx) => {
      if (idx % 2 === 0 || idx === word.coords.length - 1) {
        const pos = this.gridView.getCellCenterRelative(pt, this.phoneFrame);
        this.fx.burstAt(pos.x, pos.y, 9, tint);
      }
    });
    if (word.coords.length > 0) {
      const midPt = word.coords[Math.floor(word.coords.length / 2)];
      const midPos = this.gridView.getCellCenterRelative(midPt, this.phoneFrame);
      if (midPos.x > 0 && midPos.y > 0) {
        this.fx.burstAt(midPos.x, midPos.y, 12, '#FFE082');
        this.spawnFloatingJuice(midPos.x, midPos.y - 10, `+${WORD_FIND_COIN_BONUS} 🪙`, 'coin');
      }
    }

    // Update counter & pulse newly checked-off target word pill in place without flicker
    this.updateWordsCounter();
    this.triggerElementPop(this.gameWordsCounter, 'is-counter-pop');
    this.renderClues(false, word.id);

    // Advance playable Level 1 tutorial hand to the next unfound word and highlight crossing letters
    if (this.playableTutorialActive) {
      const activeWords = this.getActiveLayerWords();
      const foundCoordKeys = new Set(word.coords.map((pt) => `${pt.r},${pt.c}`));
      let crossingWord: PlacedWord | null = null;
      const intersectCoords: GridCoord[] = [];
      for (const other of activeWords) {
        if (other.found || other.id === word.id) continue;
        for (const pt of other.coords) {
          if (foundCoordKeys.has(`${pt.r},${pt.c}`)) {
            if (!crossingWord) crossingWord = other;
            intersectCoords.push(pt);
          }
        }
      }
      this.playableTutorialPreferredWordId = crossingWord ? crossingWord.id : null;
      this.playableTutorialHadIntersect = intersectCoords.length > 0;
      this.updatePlayableTutorialGuide();
      if (intersectCoords.length > 0) {
        this.gridView.highlightIntersectingCells(intersectCoords, 2400);
        for (const pt of intersectCoords) {
          const pos = this.gridView.getCellCenterRelative(pt, this.phoneFrame);
          if (pos.x > 0 && pos.y > 0) {
            this.fx.burstAt(pos.x, pos.y, 10, '#FFB74D');
          }
        }
      }
    }

    // Collapsing Grid Mode handling
    if (this.levelData.config.collapsingMode) {
      const levelAtStart = this.levelData.config.level;
      const timerId = window.setTimeout(() => {
        this.pendingCollapseTimers.delete(timerId);
        if (this.screen !== 'playing' || !this.levelData || this.levelData.config.level !== levelAtStart) {
          return;
        }
        this.markNonSharedCellsPopped(word);
        this.gridView.popCells(word.coords.filter((pt) => this.poppedCells.has(`${pt.r},${pt.c}`)));
        this.gridView.redrawPills();
        this.checkLayerOrLevelComplete();
      }, 360);
      this.pendingCollapseTimers.add(timerId);
    } else {
      this.checkLayerOrLevelComplete();
    }

    this.saveNow();
    this.syncWindowHandleState();
  }

  private markNonSharedCellsPopped(foundWord: PlacedWord): void {
    const activeWords = this.getActiveLayerWords();
    for (const pt of foundWord.coords) {
      const sharedWithUnfound = activeWords.some(
        (other) =>
          !other.found &&
          other.id !== foundWord.id &&
          other.coords.some((oc) => oc.r === pt.r && oc.c === pt.c),
      );
      if (!sharedWithUnfound) {
        this.poppedCells.add(`${pt.r},${pt.c}`);
      }
    }
  }

  private checkLayerOrLevelComplete(): void {
    if (!this.levelData) return;
    const activeWords = this.getActiveLayerWords();
    const layerDone = activeWords.every((w) => w.found);
    if (!layerDone) return;

    if (this.levelData.config.collapsingMode && this.activeLayer === 1 && this.levelData.layer2Grid) {
      // Transition into Wave 2 deep words with a joyful cascade!
      this.activeLayer = 2;
      this.zappedCells.clear();
      this.spotlightCells.clear();
      this.poppedCells.clear();
      this.visibleClueIds = [];
      this.refillVisibleClueSlots();
      this.updateLayerBadge();
      this.renderClues(true);
      this.audio.playSparkle();
      this.showToast('Grid collapsed! Deep words revealed! ✨');

      this.gridView.renderGrid(
        this.levelData.layer2Grid,
        this.getActiveLayerWords(),
        this.zappedCells,
        this.spotlightCells,
        this.poppedCells,
        true,
      );
      this.saveNow();
      return;
    }

    this.completeCurrentLevel();
  }

  private completeCurrentLevel(): void {
    if (!this.levelData || this.screen === 'gameover') return;
    this.stopTimer();
    this.gridView.resetDrag();
    this.fireflies?.clear();
    this.screen = 'gameover';

    const wasPlayableTutorial = this.playableTutorialActive;
    const wasFirstLaunchTutorial = this.playableTutorialIsFirstLaunch;
    const savedResumeLevel = this.playableTutorialSavedResumeLevel;
    if (wasPlayableTutorial) {
      this.playableTutorialActive = false;
      this.playableTutorialIsFirstLaunch = false;
      this.playableTutorialSavedResumeLevel = null;
      this.playableTutorialPreferredWordId = null;
      this.playableTutorialHadIntersect = false;
      this.hidePlayableTutorialOverlay();
      if (!wasFirstLaunchTutorial) {
        this.save.tutorialCompleted = true;
        setHasCompletedTutorialFlag(true);
        this.returnHomeAfterComplete = true;
      } else {
        // Defer hasCompletedTutorial = true until the player taps NEXT on the Congratulations popup
        this.returnHomeAfterComplete = false;
      }
    }

    const cfg = this.levelData.config;
    const stars = this.hintsUsedThisLevel === 0 ? 3 : this.hintsUsedThisLevel <= 2 ? 2 : 1;
    const today = getLocalDateKey();
    let rewardCoins = cfg.coinReward;
    let rewardGems = cfg.gemReward;
    let chapterCompleteMeta: ChapterCompletionMeta | null = null;

    if (this.isDailyChallengeMode) {
      const alreadyDone = this.save.dailyChallengeCompletedDate === today;
      if (!alreadyDone) {
        this.save.dailyChallengeCompletedDate = today;
        rewardCoins = DAILY_CHALLENGE_COINS;
        rewardGems = DAILY_CHALLENGE_GEMS;
        this.save.coins += rewardCoins;
        this.save.gems += rewardGems;
      } else {
        rewardCoins = 15;
        rewardGems = 0;
        this.save.coins += rewardCoins;
      }
      this.save.levelsCompletedSinceAd += 1;
    } else if (this.isMysteryThemeMode) {
      rewardCoins = 50;
      rewardGems = 10;
      this.save.coins += rewardCoins;
      this.save.gems += rewardGems;
      this.save.mysteryThemeCompletedCount += 1;
      this.save.levelsCompletedSinceAd += 1;
    } else if (wasPlayableTutorial && !wasFirstLaunchTutorial) {
      // Replaying tutorial from Settings: reward small bonus without overwriting player's main level
      rewardCoins = 10;
      rewardGems = 0;
      this.save.coins += rewardCoins;
      if (savedResumeLevel !== null) {
        this.save.currentLevel = savedResumeLevel;
      }
    } else {
      const prevStars = this.save.starsByLevel[String(cfg.level)] || 0;
      this.save.starsByLevel[String(cfg.level)] = Math.max(prevStars, stars);

      rewardCoins = cfg.coinReward;
      rewardGems = cfg.gemReward;
      this.save.coins += rewardCoins;
      this.save.gems += rewardGems;
      this.save.inProgress = null;
      if (cfg.level >= this.save.highestUnlocked && cfg.level < 1000) {
        this.save.highestUnlocked = cfg.level + 1;
      }
      this.save.currentLevel = Math.min(1000, cfg.level + 1);
      this.save.levelsCompletedSinceAd += 1;
      this.save.completedRounds += 1;

      const meta = CHAPTER_COMPLETIONS[cfg.level];
      if (meta) {
        chapterCompleteMeta = meta;
        this.save.coins += meta.bonusCoins;
        this.save.gems += meta.bonusGems;
      }

      // Record used words & theme so future rounds do not repeat them
      const usedWordSet = new Set(this.save.usedWords);
      for (const w of this.levelData.words) {
        usedWordSet.add(w.word);
      }
      const usedWordArr = Array.from(usedWordSet);
      this.save.usedWords = usedWordArr.length > 2150 ? usedWordArr.slice(-120) : usedWordArr;

      if (this.levelData.themeId) {
        const usedThemeSet = new Set(this.save.usedThemes);
        usedThemeSet.add(this.levelData.themeId);
        const usedThemeArr = Array.from(usedThemeSet);
        this.save.usedThemes = usedThemeArr.length > 140 ? usedThemeArr.slice(-20) : usedThemeArr;
      }
    }

    // Update Daily Goal & Daily Streak (5 levels/day)
    syncDailyProgress(this.save);
    if (!wasPlayableTutorial || wasFirstLaunchTutorial) {
      this.save.levelsCompletedToday += 1;
      if (this.save.levelsCompletedToday >= DAILY_GOAL_LEVELS && this.save.lastStreakDate !== today) {
        this.save.dailyStreak += 1;
        this.save.lastStreakDate = today;
      }
    }

    this.saveNow();
    this.refreshCoinDisplays();
    this.refreshDailyUI();
    this.audio.playLevelComplete();
    this.fx.celebrateConfetti();
    triggerHaptic([20, 40, 20, 40, 35], this.save.settings.hapticsEnabled);

    // Celebratory Level 1 FTUE Congratulations Popup -> NEXT transitions to Home Screen at Level 2
    if (wasFirstLaunchTutorial) {
      this.showCongratsPopup({
        heading: 'LEVEL 1 COMPLETED!',
        coins: rewardCoins,
        gems: rewardGems,
        stars,
        note: 'Level 2 & the Home Screen are now unlocked!',
        nextLabel: 'NEXT →',
        showExtraActions: false,
        onNext: () => this.completeFtueToHome(),
      });
      return;
    }

    // Celebratory Congratulations Popup after completing each Chapter (Lv. 20, 200, 600, 1000)
    if (chapterCompleteMeta) {
      const meta = chapterCompleteMeta;
      this.showCongratsPopup({
        heading: `LEVEL ${cfg.level} COMPLETED!`,
        coins: rewardCoins + meta.bonusCoins,
        gems: rewardGems + meta.bonusGems,
        stars,
        note: `${meta.ribbon} — ${meta.unlockNote}`,
        nextLabel: 'NEXT →',
        showExtraActions: false,
        onNext: () => {
          if (meta.nextLevel !== null) {
            this.startLevel(meta.nextLevel);
          } else {
            this.refreshHomeUI();
            this.showScreen('title');
          }
        },
      });
      return;
    }

    // Unified Celebratory Congratulations Popup after every round
    let roundHeading =
      cfg.level >= 1000 ? 'ALL 1,000 LEVELS COMPLETED!' : `LEVEL ${cfg.level} COMPLETED!`;
    if (this.isDailyChallengeMode) {
      roundHeading = 'DAILY CHALLENGE COMPLETED!';
    } else if (this.isMysteryThemeMode) {
      roundHeading = 'MYSTERY THEME COMPLETED!';
    } else if (wasPlayableTutorial && !wasFirstLaunchTutorial) {
      roundHeading = 'TUTORIAL COMPLETED!';
    }

    const mins = Math.floor(this.elapsedSec / 60);
    const secs = this.elapsedSec % 60;
    const statsNote = `Time: ${mins}m ${String(secs).padStart(2, '0')}s • Words Found: ${this.levelData.words.length}/${this.levelData.words.length}`;

    this.showCongratsPopup({
      heading: roundHeading,
      coins: rewardCoins,
      gems: rewardGems,
      stars,
      note: statsNote,
      nextLabel: 'NEXT →',
      showExtraActions: !wasPlayableTutorial,
      doubleCoinsBonus: rewardCoins,
      onNext: () => {
        if (this.returnHomeAfterComplete) {
          this.returnHomeAfterComplete = false;
          this.isDailyChallengeMode = false;
          this.isMysteryThemeMode = false;
          this.refreshHomeUI();
          this.showScreen('title');
          this.showToast('Welcome! Explore Levels, Shop & Activities ✨');
          return;
        }
        if (this.isMysteryThemeMode) {
          this.startMysteryThemeMode();
          return;
        }
        if (this.isDailyChallengeMode) {
          this.isDailyChallengeMode = false;
          this.startLevel(this.save.currentLevel);
          return;
        }
        const nextLvl = Math.min(1000, (this.levelData?.config.level ?? this.save.currentLevel) + 1);
        this.startLevel(nextLvl);
      },
    });

    // Trigger interstitial at most once every 4 completed levels
    if (this.save.levelsCompletedSinceAd >= 4) {
      this.save.levelsCompletedSinceAd = 0;
      this.saveNow();
      window.clearTimeout(this.pendingInterstitialTimer);
      this.pendingInterstitialTimer = window.setTimeout(() => {
        this.pendingInterstitialTimer = 0;
        if (this.screen === 'gameover' && !this.adActive && !this.modalFtueComplete.hidden) {
          window.AdMobHooks?.showInterstitialAd();
        }
      }, 600);
    }
  }

  private cheerHomeBear(): void {
    if (!this.homeBearImg || !this.homeMascotHalo) return;
    this.audio.playSparkle();
    this.homeBearImg.src = 'assets/sprites/bear_happy.png';
    this.homeBearImg.classList.remove('is-happy');
    void this.homeBearImg.offsetWidth;
    this.homeBearImg.classList.add('is-happy');

    const frameRect = this.phoneFrame.getBoundingClientRect();
    const haloRect = this.homeMascotHalo.getBoundingClientRect();
    if (haloRect.width > 0) {
      const cx = haloRect.left - frameRect.left + haloRect.width * 0.5;
      const cy = haloRect.top - frameRect.top + haloRect.height * 0.35;
      this.fx.burstHeartsAndStars(cx, cy, 12);
    }

    this.showToast('Baby Bear wishes you a cosy word puzzle! 🌸');
    window.clearTimeout(this.homeBearTimer);
    this.homeBearTimer = window.setTimeout(() => {
      if (!this.homeBearImg) return;
      this.homeBearImg.src = 'assets/sprites/bear_home.png';
      this.homeBearImg.classList.remove('is-happy');
    }, 1400);
  }

  private cheerBear(): void {
    if (!this.gameBearImg) return;
    this.gameBearImg.src = 'assets/sprites/bear_happy.png';
    this.gameBearImg.classList.remove('is-cheering');
    void this.gameBearImg.offsetWidth;
    this.gameBearImg.classList.add('is-cheering');

    const frameRect = this.phoneFrame.getBoundingClientRect();
    const bearRect = this.gameBearImg.getBoundingClientRect();
    if (bearRect.width > 0) {
      const cx = bearRect.left - frameRect.left + bearRect.width * 0.5;
      const cy = bearRect.top - frameRect.top + bearRect.height * 0.5;
      this.fx.burstHeartsAndStars(cx, cy, 12);
      this.spawnFloatingJuice(cx, cy - 12, '♥', 'heart');
    }

    window.clearTimeout(this.bearCheerTimer);
    this.bearCheerTimer = window.setTimeout(() => {
      if (!this.gameBearImg) return;
      this.gameBearImg.src = 'assets/sprites/bear_sleep.png';
      this.gameBearImg.classList.remove('is-cheering');
    }, 1500);
  }

  private celebratePartyBear(): void {
    if (!this.partyBearImg) return;
    this.triggerElementPop(this.partyBearImg, 'is-super-bounce');
    const frameRect = this.phoneFrame.getBoundingClientRect();
    const bearRect = this.partyBearImg.getBoundingClientRect();
    if (bearRect.width > 0) {
      const cx = bearRect.left - frameRect.left + bearRect.width * 0.5;
      const cy = bearRect.top - frameRect.top + bearRect.height * 0.4;
      this.fx.burstHeartsAndStars(cx, cy, 14);
      this.spawnFloatingJuice(cx, cy - 14, '♥', 'heart');
    }
  }

  private handleShuffleAction(): void {
    if (this.screen !== 'playing' || !this.levelData) return;
    this.audio.playSparkle();
    triggerHaptic(12, this.save.settings.hapticsEnabled);

    const activeWords = this.getActiveLayerWords().filter((w) => !w.found);
    const nudgeCoords: GridCoord[] = [];
    if (activeWords.length > 0) {
      const target =
        (this.focusedClueId !== null
          ? activeWords.find((w) => w.id === this.focusedClueId)
          : undefined) || activeWords[Math.floor(Math.random() * activeWords.length)];
      nudgeCoords.push(target.coords[0]);
      if (target.coords.length > 1) nudgeCoords.push(target.coords[1]);
    }
    this.gridView.playShuffleWave(nudgeCoords);
    this.showToast(`Tiles nudged! (${describeAllowedDirections(this.levelData.config.allowedDirs)})`);
  }

  private useHintOrExtraClue(_preferExtraClue: boolean): void {
    if (this.screen !== 'playing' || !this.levelData || this.adActive || !this.modalAd.hidden) return;
    const unfoundNow = this.getActiveLayerWords().filter((w) => !w.found);
    if (unfoundNow.length === 0) return;

    const maxHints = this.getMaxHintsForCurrentLevel() ?? MAX_HINTS_PER_LEVEL;
    if (this.hintsUsedThisLevel >= maxHints) {
      this.audio.playMiss();
      this.showToast(`Hint limit reached! Max ${maxHints} hints per level (0/${maxHints}).`);
      return;
    }

    this.openPowerupChoiceModal('hint');
  }

  private executeHintSpotlight(levelAtStart: number): void {
    if (
      this.screen !== 'playing' ||
      !this.levelData ||
      this.levelData.config.level !== levelAtStart
    ) {
      return;
    }
    const maxHints = this.getMaxHintsForCurrentLevel() ?? MAX_HINTS_PER_LEVEL;
    if (this.hintsUsedThisLevel >= maxHints) return;

    const unfound = this.getActiveLayerWords().filter((w) => !w.found);
    const targetWord =
      (this.focusedClueId !== null
        ? unfound.find((w) => w.id === this.focusedClueId)
        : undefined) || unfound[0];
    if (!targetWord) return;

    this.hintsUsedThisLevel++;
    this.audio.playSparkle();
    triggerHaptic(15, this.save.settings.hapticsEnabled);
    this.cheerBear();

    const unlitCoord =
      targetWord.coords.find((pt) => !this.spotlightCells.has(`${pt.r},${pt.c}`)) ||
      targetWord.coords[0];

    this.spotlightCells.add(`${unlitCoord.r},${unlitCoord.c}`);
    this.gridView.addSpotlight(unlitCoord);

    const pos = this.gridView.getCellCenterRelative(unlitCoord, this.phoneFrame);
    this.fx.burstAt(pos.x, pos.y, 12, '#FFE082');
    this.fireflies?.spawnHintWave(20);
    this.refreshCoinDisplays();
    this.refreshHintBadges();
    const rem = Math.max(0, maxHints - this.hintsUsedThisLevel);
    this.showToast(`Spotlight on "${targetWord.word}" (${rem}/${maxHints} hints left) ✨`);
    this.saveNow();
    this.syncWindowHandleState();
  }

  private collectZapCandidates(): GridCoord[] {
    if (!this.levelData) return [];
    const activeWords = this.getActiveLayerWords().filter((w) => !w.found);
    const protectedKeys = new Set<string>();
    for (const w of activeWords) {
      for (const pt of w.coords) {
        protectedKeys.add(`${pt.r},${pt.c}`);
      }
    }

    const size = this.levelData.config.gridSize;
    const candidates: GridCoord[] = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const key = `${r},${c}`;
        if (!protectedKeys.has(key) && !this.zappedCells.has(key) && !this.poppedCells.has(key)) {
          candidates.push({ r, c });
        }
      }
    }
    return candidates;
  }

  private handleZapDecoys(): void {
    if (this.screen !== 'playing' || !this.levelData || this.adActive || !this.modalAd.hidden) return;
    const maxZaps = this.getMaxZapsForCurrentLevel();
    if (maxZaps <= 0) {
      this.audio.playMiss();
      this.showToast('Zap Decoys are disabled in Impossible Tier (Lv. 900–1,000)!');
      return;
    }
    if (this.zapUsesThisLevel >= maxZaps) {
      this.audio.playMiss();
      this.showToast(`Limit reached! Max ${maxZaps} Zap Decoys per level (0/${maxZaps}).`);
      return;
    }

    if (this.collectZapCandidates().length === 0) {
      this.showToast('All decoy letters are already cleared! ✨');
      return;
    }

    this.openPowerupChoiceModal('zap');
  }

  private executeZapDecoys(levelAtStart: number): void {
    const maxZaps = this.getMaxZapsForCurrentLevel();
    if (
      this.screen !== 'playing' ||
      !this.levelData ||
      this.levelData.config.level !== levelAtStart ||
      this.zapUsesThisLevel >= maxZaps
    ) {
      return;
    }
    const candidates = this.collectZapCandidates();
    if (candidates.length === 0) {
      this.showToast('All decoy letters are already cleared! ✨');
      return;
    }
    this.zapUsesThisLevel += 1;
    // Pick up to 15 random scrambled filler letters
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    const zapLimit = this.levelData.config.gridSize <= 6 ? 8 : 15;
    const toZap = candidates.slice(0, zapLimit);
    this.gridView.zapCells(toZap);
    toZap.forEach((pt) => {
      this.zappedCells.add(`${pt.r},${pt.c}`);
      const pos = this.gridView.getCellCenterRelative(pt, this.phoneFrame);
      this.fx.burstAt(pos.x, pos.y, 4, '#A8D8EA');
    });
    this.audio.playSparkle();
    triggerHaptic(18, this.save.settings.hapticsEnabled);
    this.refreshCoinDisplays();
    this.refreshHintBadges();
    const remaining = Math.max(0, maxZaps - this.zapUsesThisLevel);
    this.showToast(`Zapped ${toZap.length} decoy letters! (${remaining}/${maxZaps} left) ✨`);
    this.saveNow();
    this.syncWindowHandleState();
  }

  private openPowerupChoiceModal(kind: 'hint' | 'zap'): void {
    this.activePowerupKind = kind;
    this.audio.playTap();

    if (kind === 'hint') {
      const maxHints = this.getMaxHintsForCurrentLevel() ?? MAX_HINTS_PER_LEVEL;
      const rem = Math.max(0, maxHints - this.hintsUsedThisLevel);
      const canAfford = this.save.coins >= HINT_COIN_COST;
      this.powerupModalTitle.textContent = 'USE HINT';
      this.powerupModalDesc.textContent = 'Spotlight a starting letter for your target word.';
      this.powerupModalUses.textContent = `${rem} / ${maxHints} hints left this level`;

      if (this.save.hints > 0) {
        this.powerupFreeHintCount.textContent = String(this.save.hints);
        this.btnPowerupFreeHint.hidden = false;
      } else {
        this.btnPowerupFreeHint.hidden = true;
      }

      this.btnPowerupCurrency.className = 'btn-cozy btn-gold';
      this.powerupCurrencyIcon.className = 'coin-icon small';
      this.powerupCurrencyLabel.textContent = `Use ${HINT_COIN_COST} Gold Coins (${this.save.coins})`;
      this.btnPowerupCurrency.disabled = !canAfford;
    } else {
      const maxZaps = this.getMaxZapsForCurrentLevel();
      const rem = Math.max(0, maxZaps - this.zapUsesThisLevel);
      const canAfford = this.save.gems >= ZAP_GEM_COST;
      const zapCount = (this.levelData?.config.gridSize ?? 10) <= 6 ? 8 : 15;
      this.powerupModalTitle.textContent = 'ZAP DECOYS';
      this.powerupModalDesc.textContent = `Fade out ${zapCount} filler decoy letters from the grid.`;
      this.powerupModalUses.textContent = `${rem} / ${maxZaps} zaps left this level`;
      this.btnPowerupFreeHint.hidden = true;
      this.btnPowerupCurrency.className = 'btn-cozy btn-ruby';
      this.powerupCurrencyIcon.className = 'gem-icon small';
      this.powerupCurrencyLabel.textContent = `Use ${ZAP_GEM_COST} Red Gems (${this.save.gems})`;
      this.btnPowerupCurrency.disabled = !canAfford;
    }

    this.openModal(this.modalPowerup);
  }

  private handlePowerupFreeHintChoice(): void {
    if (!this.levelData || this.activePowerupKind !== 'hint') return;
    if (this.save.hints <= 0) {
      this.audio.playMiss();
      this.showToast('No Free Hints left! Grab 3 Free Hints in the Shop.');
      return;
    }
    const levelAtStart = this.levelData.config.level;
    this.save.hints = Math.max(0, this.save.hints - 1);
    this.closeModal(this.modalPowerup);
    this.executeHintSpotlight(levelAtStart);
  }

  private handlePowerupCurrencyChoice(): void {
    if (!this.levelData || !this.activePowerupKind) return;
    const levelAtStart = this.levelData.config.level;

    if (this.activePowerupKind === 'hint') {
      if (this.save.coins < HINT_COIN_COST) {
        this.audio.playMiss();
        this.showToast(`Need ${HINT_COIN_COST} Gold Coins! Watch an ad or use Watch Ad below.`);
        return;
      }
      this.save.coins -= HINT_COIN_COST;
      this.closeModal(this.modalPowerup);
      this.executeHintSpotlight(levelAtStart);
    } else {
      if (this.save.gems < ZAP_GEM_COST) {
        this.audio.playMiss();
        this.showToast(`Need ${ZAP_GEM_COST} Red Gems! Watch an ad or use Watch Ad below.`);
        return;
      }
      this.save.gems -= ZAP_GEM_COST;
      this.closeModal(this.modalPowerup);
      this.executeZapDecoys(levelAtStart);
    }
  }

  private handlePowerupAdChoice(): void {
    if (!this.levelData || !this.activePowerupKind || this.adActive) return;
    const kind = this.activePowerupKind;
    const levelAtStart = this.levelData.config.level;
    this.closeModal(this.modalPowerup);

    if (kind === 'hint') {
      const maxHints = this.getMaxHintsForCurrentLevel() ?? MAX_HINTS_PER_LEVEL;
      const useNum = this.hintsUsedThisLevel + 1;
      window.AdMobHooks?.showRewardedAd(
        (rewarded) => {
          if (rewarded) this.executeHintSpotlight(levelAtStart);
        },
        `Hint Spotlight (${useNum}/${maxHints})`,
        true,
      );
    } else {
      const maxZaps = this.getMaxZapsForCurrentLevel();
      const useNum = this.zapUsesThisLevel + 1;
      window.AdMobHooks?.showRewardedAd(
        (rewarded) => {
          if (rewarded) this.executeZapDecoys(levelAtStart);
        },
        `Zap Decoys (${useNum}/${maxZaps})`,
        true,
      );
    }
  }

  private openTutorial(isFirstStart: boolean): void {
    this.tutorialStep = 0;
    this.tutorialLaunchedFromFirstStart = isFirstStart;
    this.renderTutorialStep();
    this.openModal(this.modalTutorial);
    this.triggerCardAnimation(this.modalTutorial);
    this.syncWindowHandleState();
  }

  private renderTutorialStep(): void {
    const steps: Array<{
      title: string;
      desc: string;
      chips: string[];
      visual: string;
    }> = [
      {
        title: 'Welcome to WordSpin!',
        desc: 'Explore unique themed puzzles covering English grammar, world monuments, countries, planets, fairy tales, and nature.',
        chips: ['Lv. 1–20: 6×6', 'Lv. 21–200: 8×8', 'Lv. 201–500: 10×10', 'Lv. 501–1,000: 12×12'],
        visual: `
          <div class="tut-welcome-stage">
            <img src="assets/sprites/bear_home.png" alt="" class="tut-bear-img" />
            <div class="tut-grid-badges">
              <span class="tut-size-pill">🏖️ Lv. 1–20 &bull; 6×6</span>
              <span class="tut-size-pill">🌲 Lv. 21–200 &bull; 8×8</span>
              <span class="tut-size-pill">🏰 Lv. 201–500 &bull; 10×10</span>
              <span class="tut-size-pill">🌌 Lv. 501–1,000 &bull; 12×12</span>
            </div>
          </div>`,
      },
      {
        title: 'Drag to Find Target Words',
        desc: 'Look at the pastel-red theme banner and blue target pills above the board. Drag across letters horizontally, vertically, or diagonally to highlight each match!',
        chips: ['↔ Across', '↕ Down', '⤢ Diagonals', 'Tap a pill to focus'],
        visual: `
          <div class="tut-drag-demo">
            <span class="tut-mini-theme">SEA &amp; BEACH</span>
            <div class="tut-mini-targets">
              <span class="tut-mini-pill is-done">SAND</span>
              <span class="tut-mini-pill">WAVE</span>
              <span class="tut-mini-pill">PALM</span>
            </div>
            <div class="tut-mini-grid">
              <span class="tut-tile is-found">S</span>
              <span class="tut-tile is-found">A</span>
              <span class="tut-tile is-found">N</span>
              <span class="tut-tile is-found">D</span>
              <span class="tut-tile is-hl">W</span>
              <span class="tut-tile is-hl">A</span>
              <span class="tut-tile is-hl">V</span>
              <span class="tut-tile is-hl">E</span>
            </div>
          </div>`,
      },
      {
        title: 'Helpful Power-Ups',
        desc: 'Stuck on a tricky spot? Use the bottom action bar anytime during a puzzle:',
        chips: ['Shuffle: Free', 'Hint: 20 🪙 or Ad', 'Zap Decoys: 10 💎 or Ad'],
        visual: `
          <div class="tut-powerup-row">
            <div class="tut-pu-card pu-sky">
              <span class="tut-pu-ico">🔀</span>
              <span>Shuffle</span>
              <span class="tut-pu-sub">Nudges tiles</span>
            </div>
            <div class="tut-pu-card pu-gold">
              <span class="tut-pu-ico">💡</span>
              <span>Hint</span>
              <span class="tut-pu-sub">Spotlights letter</span>
            </div>
            <div class="tut-pu-card pu-coral">
              <span class="tut-pu-ico">⚡</span>
              <span>Zap Decoys</span>
              <span class="tut-pu-sub">Fades fillers</span>
            </div>
          </div>`,
      },
      {
        title: 'Activities & Daily Rewards',
        desc: 'Tap ACTIVITIES on the Home screen to earn free Gold Coins, Red Gems, and special aurora themes every day!',
        chips: ['5 levels/day = Streak', 'Free Daily Spin', 'Daily Challenge Lv. 10'],
        visual: `
          <div class="tut-act-grid">
            <div class="tut-act-chip"><span>🔥</span><span>Daily Streak</span></div>
            <div class="tut-act-chip"><span>🎡</span><span>Spin Wheel</span></div>
            <div class="tut-act-chip"><span>🎁</span><span>Mystery Gift</span></div>
            <div class="tut-act-chip"><span>📅</span><span>Daily Challenge</span></div>
          </div>`,
      },
      {
        title: 'Exit & Auto-Resume Anytime',
        desc: 'Tap Exit in the top-left corner whenever you need a break. Every found word, hint, and zapped tile is saved automatically so you can resume right where you left off!',
        chips: ['Auto-Saved Progress', 'Replay Tutorial via ? or Settings'],
        visual: `
          <div class="tut-resume-box">
            <div class="tut-resume-pill">▶ PLAY &bull; RESUME LEVEL</div>
            <span class="tut-resume-note">💾 Your progress is always safe &amp; ready!</span>
          </div>`,
      },
    ];

    const idx = Math.max(0, Math.min(steps.length - 1, this.tutorialStep));
    const current = steps[idx];
    this.tutorialStepBadge.textContent = `STEP ${idx + 1} OF ${steps.length}`;
    this.tutorialVisual.innerHTML = current.visual;
    this.tutorialTitle.textContent = current.title;
    this.tutorialDesc.textContent = current.desc;
    this.tutorialChips.innerHTML = current.chips
      .map((c) => `<span class="tutorial-chip">${c}</span>`)
      .join('');

    this.tutorialDots.querySelectorAll<HTMLButtonElement>('.tutorial-dot').forEach((dot, i) => {
      dot.classList.toggle('is-active', i === idx);
      dot.setAttribute('aria-selected', i === idx ? 'true' : 'false');
    });

    this.btnTutorialPrev.hidden = idx === 0;
    if (idx === steps.length - 1) {
      this.btnTutorialNext.textContent =
        this.tutorialLaunchedFromFirstStart && this.screen === 'title'
          ? `PLAY LEVEL ${this.save.currentLevel}! ✨`
          : 'GOT IT! ✨';
    } else {
      this.btnTutorialNext.textContent = 'Next →';
    }
  }

  private finishTutorial(autoStartLevel: boolean): void {
    this.save.tutorialCompleted = true;
    this.tutorialLaunchedFromFirstStart = false;
    this.closeModal(this.modalTutorial);
    this.saveNow();
    this.syncWindowHandleState();
    if (autoStartLevel && this.screen === 'title') {
      this.startLevel(this.save.currentLevel);
    }
  }

  // ==================== PLAYABLE LEVEL 1 HAND-GUIDED TUTORIAL ====================

  private isFtueHudLocked(): boolean {
    return this.ftueHudLocked && this.playableTutorialActive && this.playableTutorialIsFirstLaunch;
  }

  private setFtueHudLocked(locked: boolean): void {
    this.ftueHudLocked = locked;
    this.screenGame.classList.toggle('is-ftue-locked', locked);
  }

  private completeFtueToHome(): void {
    this.closeModal(this.modalFtueComplete);
    this.playableTutorialActive = false;
    this.playableTutorialIsFirstLaunch = false;
    this.playableTutorialSavedResumeLevel = null;
    this.playableTutorialPreferredWordId = null;
    this.playableTutorialHadIntersect = false;
    this.returnHomeAfterComplete = false;
    this.setFtueHudLocked(false);
    this.hidePlayableTutorialOverlay();

    this.save.tutorialCompleted = true;
    setHasCompletedTutorialFlag(true);
    this.saveNow();

    this.refreshHomeUI();
    this.showScreen('title');
    this.syncWindowHandleState();
  }

  private triggerCongratsFireworks(): void {
    this.fx.celebrateConfetti();
    const frameRect = this.phoneFrame.getBoundingClientRect();
    if (frameRect.width > 0 && frameRect.height > 0) {
      this.fx.burstHeartsAndStars(frameRect.width * 0.25, frameRect.height * 0.24, 14);
      this.fx.burstHeartsAndStars(frameRect.width * 0.75, frameRect.height * 0.24, 14);
    }
    window.clearTimeout(this.congratsFireworkTimer);
    this.congratsFireworkTimer = window.setTimeout(() => {
      this.congratsFireworkTimer = 0;
      if (!this.modalFtueComplete.hidden) {
        const rect = this.phoneFrame.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          this.fx.burstHeartsAndStars(rect.width * 0.5, rect.height * 0.22, 20);
          this.fx.celebrateConfetti();
        }
      }
    }, 340);
  }

  private handleCongratsNext(): void {
    const onNext = this.pendingCongratsOnNext;
    this.pendingCongratsOnNext = null;
    window.clearTimeout(this.congratsFireworkTimer);
    this.congratsFireworkTimer = 0;
    this.closeModal(this.modalFtueComplete);
    if (onNext) {
      onNext();
    } else {
      this.syncWindowHandleState();
    }
  }

  private showCongratsPopup(opts: {
    heading: string;
    coins: number;
    gems: number;
    stars?: number;
    note?: string;
    nextLabel?: string;
    showExtraActions?: boolean;
    doubleCoinsBonus?: number;
    onNext?: () => void;
  }): void {
    const starCount = Math.max(0, Math.min(3, opts.stars ?? 3));
    const starEls = this.ftueCompleteStars.querySelectorAll('.star-ico');
    starEls.forEach((el, idx) => {
      el.classList.toggle('is-dim', idx >= starCount);
    });

    this.congratsSubtitleHeading.textContent = opts.heading;

    const hasCoins = opts.coins > 0;
    const hasGems = opts.gems > 0;
    this.congratsRewardsPill.hidden = !hasCoins && !hasGems;
    this.congratsCoinChip.hidden = !hasCoins;
    this.congratsGemChip.hidden = !hasGems;
    this.congratsRewardDivider.hidden = !(hasCoins && hasGems);
    if (hasCoins) {
      this.ftueRewardCoins.textContent = `+${opts.coins}`;
    }
    if (hasGems) {
      this.ftueRewardGems.textContent = `+${opts.gems}`;
    }

    if (opts.note) {
      this.congratsNote.textContent = opts.note;
      this.congratsNote.hidden = false;
    } else {
      this.congratsNote.hidden = true;
    }

    this.btnFtueNext.textContent = opts.nextLabel ?? 'NEXT →';

    const showExtra = Boolean(opts.showExtraActions);
    this.congratsExtraActions.hidden = !showExtra;
    if (showExtra) {
      const bonus = opts.doubleCoinsBonus ?? opts.coins;
      this.btnCongratsDouble.hidden = bonus <= 0;
      this.btnCongratsDouble.disabled = false;
      this.btnCongratsDouble.classList.remove('is-claimed');
      this.btnCongratsDouble.innerHTML = `DOUBLE COINS 🎬 <span id="congrats-double-amt">(+${bonus})</span>`;
    }

    this.pendingCongratsOnNext = opts.onNext ?? null;
    this.openModal(this.modalFtueComplete);
    this.triggerCardAnimation(this.modalFtueComplete);

    if (hasCoins) {
      this.animateNumber(this.ftueRewardCoins, 0, opts.coins, 480, (n) => `+${n}`);
    }
    if (hasGems) {
      this.animateNumber(this.ftueRewardGems, 0, opts.gems, 480, (n) => `+${n}`);
    }

    this.triggerCongratsFireworks();
    this.syncWindowHandleState();
  }

  private getPlayableTutorialTargetWord(): PlacedWord | null {
    if (!this.levelData) return null;
    const activeWords = this.getActiveLayerWords();
    if (this.playableTutorialPreferredWordId !== null) {
      const preferred = activeWords.find(
        (w) => !w.found && w.id === this.playableTutorialPreferredWordId,
      );
      if (preferred) return preferred;
    }
    return activeWords.find((w) => !w.found) ?? null;
  }

  public startPlayableTutorial(isFirstLaunch: boolean): void {
    this.playableTutorialActive = true;
    this.playableTutorialIsFirstLaunch = isFirstLaunch;
    this.playableTutorialSavedResumeLevel = isFirstLaunch ? null : this.save.currentLevel;
    this.playableTutorialPreferredWordId = null;
    this.playableTutorialHadIntersect = false;

    // Launch Level 1 fresh with tutorial hand active
    this.startLevel(1, true);
    this.playableTutorialActive = true;
    this.playableTutorialIsFirstLaunch = isFirstLaunch;
    this.setFtueHudLocked(isFirstLaunch);
    this.btnSkipPlayableTutorial.hidden = isFirstLaunch;
    this.playableTutorialBanner.hidden = false;

    // Wait two frames so CSS grid tiles settle to exact bounding rects before positioning the hand
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (this.playableTutorialActive && this.screen === 'playing') {
          this.updatePlayableTutorialGuide();
        }
      });
    });
    this.syncWindowHandleState();
  }

  private exitPlayableTutorialToHome(): void {
    const savedResume = this.playableTutorialSavedResumeLevel;
    const wasFirst = this.playableTutorialIsFirstLaunch;
    this.playableTutorialActive = false;
    this.playableTutorialIsFirstLaunch = false;
    this.playableTutorialSavedResumeLevel = null;
    this.playableTutorialPreferredWordId = null;
    this.playableTutorialHadIntersect = false;
    this.setFtueHudLocked(false);
    this.hidePlayableTutorialOverlay();
    this.stopTimer();
    if (!wasFirst && savedResume !== null) {
      this.save.currentLevel = savedResume;
    }
    this.save.tutorialCompleted = true;
    setHasCompletedTutorialFlag(true);
    this.saveNow();
    this.refreshHomeUI();
    this.showScreen('title');
  }

  private hidePlayableTutorialOverlay(): void {
    window.clearTimeout(this.tutorialHandResumeTimer);
    this.tutorialHandResumeTimer = 0;
    this.stopTutorialHandLoop();
    this.tutorialHandPaused = false;
    this.tutorialHandTargetCoords = null;
    this.tutorialHandPoints = null;
    this.tutorialHandLastSweptCount = -1;
    this.tutorialHandOverlay.hidden = true;
    this.tutorialHandOverlay.classList.remove('is-gliding', 'is-paused');
    if (this.tutorialHandTrailSvg) {
      this.tutorialHandTrailSvg.innerHTML = '';
    }
    this.playableTutorialBanner.hidden = true;
    this.setFtueHudLocked(false);
    this.gridView.setTutorialGuideCoords(null);
  }

  private pausePlayableTutorialHand(): void {
    if (!this.playableTutorialActive) return;
    window.clearTimeout(this.tutorialHandResumeTimer);
    this.tutorialHandResumeTimer = 0;
    this.tutorialHandPaused = true;
    this.tutorialHandOverlay.classList.add('is-paused');
    if (this.tutorialHandTrailSvg) {
      this.tutorialHandTrailSvg.innerHTML = '';
    }
    this.tutorialHandLastSweptCount = -1;
    this.gridView.setTutorialSweptCoords(null, 0);
  }

  private resumePlayableTutorialHand(delayMs = 420): void {
    if (!this.playableTutorialActive || this.screen !== 'playing') return;
    window.clearTimeout(this.tutorialHandResumeTimer);
    this.tutorialHandResumeTimer = window.setTimeout(() => {
      this.tutorialHandResumeTimer = 0;
      if (this.playableTutorialActive && this.screen === 'playing') {
        this.tutorialHandPaused = false;
        this.tutorialHandCycleTime = 0;
        this.tutorialHandLastTs = 0;
        this.tutorialHandLastSweptCount = -1;
        this.tutorialHandOverlay.classList.remove('is-paused');
        this.measureTutorialHandPoints();
        this.renderTutorialHandFrame();
        this.startTutorialHandLoop();
      }
    }, delayMs);
  }

  private updatePlayableTutorialGuide(): void {
    if (!this.playableTutorialActive || this.screen !== 'playing' || !this.levelData) {
      this.hidePlayableTutorialOverlay();
      return;
    }

    const activeWords = this.getActiveLayerWords();
    const nextWord = this.getPlayableTutorialTargetWord();
    if (!nextWord) {
      this.hidePlayableTutorialOverlay();
      return;
    }

    const foundCount = activeWords.filter((w) => w.found).length;
    const totalCount = activeWords.length;
    const firstLetter = nextWord.word.charAt(0);
    const lastLetter = nextWord.word.charAt(nextWord.word.length - 1);

    this.playableTutorialBanner.hidden = false;
    if (foundCount === 0) {
      this.playableTutorialText.textContent = `Drag from ${firstLetter} to ${lastLetter} to form ${nextWord.word}!`;
    } else if (foundCount === totalCount - 1) {
      this.playableTutorialText.textContent = `Final word! Drag across ${nextWord.word} to complete Level 1!`;
    } else if (this.playableTutorialHadIntersect) {
      this.playableTutorialText.textContent = `Lovely! Words can cross — drag ${nextWord.word} across the glowing letter!`;
    } else if (foundCount === 1) {
      this.playableTutorialText.textContent = `Brilliant! Now drag across ${nextWord.word}!`;
    } else {
      this.playableTutorialText.textContent = `Great job! Next, drag across ${nextWord.word} (${foundCount}/${totalCount})`;
    }

    this.tutorialHandTargetCoords = nextWord.coords;
    this.gridView.setTutorialGuideCoords(nextWord.coords);
    this.positionPlayableTutorialHand();
  }

  private measureTutorialHandPoints(): boolean {
    if (!this.playableTutorialActive || this.screen !== 'playing' || !this.levelData) {
      this.tutorialHandPoints = null;
      return false;
    }
    const nextWord = this.getPlayableTutorialTargetWord();
    if (!nextWord || nextWord.coords.length === 0) {
      this.tutorialHandTargetCoords = null;
      this.tutorialHandPoints = null;
      return false;
    }

    this.tutorialHandTargetCoords = nextWord.coords;
    const startCoord = nextWord.coords[0];
    const endCoord = nextWord.coords[nextWord.coords.length - 1];
    const p1 = this.gridView.getCellCenterRelative(startCoord, this.gridBoardEl);
    const p2 = this.gridView.getCellCenterRelative(endCoord, this.gridBoardEl);
    const boardRect = this.gridBoardEl.getBoundingClientRect();
    if ((p1.x <= 0 && p1.y <= 0) || boardRect.width <= 0 || boardRect.height <= 0) {
      return false;
    }

    const tileSize = this.gridView.getTileSize();
    this.tutorialHandPoints = {
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      tileSize,
      boardW: boardRect.width,
      boardH: boardRect.height,
    };
    return true;
  }

  private positionPlayableTutorialHand(): void {
    if (!this.playableTutorialActive || this.screen !== 'playing' || !this.levelData) return;
    if (!this.measureTutorialHandPoints()) {
      this.tutorialHandOverlay.hidden = true;
      this.stopTutorialHandLoop();
      return;
    }

    this.tutorialHandPaused = false;
    this.tutorialHandCycleTime = 0;
    this.tutorialHandLastTs = 0;
    this.tutorialHandLastSweptCount = -1;
    this.tutorialHandOverlay.hidden = false;
    this.tutorialHandOverlay.classList.remove('is-paused');
    this.renderTutorialHandFrame();
    this.startTutorialHandLoop();
  }

  private startTutorialHandLoop(): void {
    if (this.tutorialHandRaf) return;
    const tick = (ts: number) => {
      this.tutorialHandRaf = 0;
      if (!this.playableTutorialActive || this.screen !== 'playing') {
        return;
      }
      if (this.tutorialHandLastTs === 0) {
        this.tutorialHandLastTs = ts;
      }
      const dt = Math.min(0.05, Math.max(0, (ts - this.tutorialHandLastTs) / 1000));
      this.tutorialHandLastTs = ts;

      if (!this.tutorialHandPaused && !this.paused) {
        this.advanceTutorialHand(dt);
      }

      if (this.playableTutorialActive && this.screen === 'playing') {
        this.tutorialHandRaf = requestAnimationFrame(tick);
      }
    };
    this.tutorialHandLastTs = 0;
    this.tutorialHandRaf = requestAnimationFrame(tick);
  }

  private stopTutorialHandLoop(): void {
    if (this.tutorialHandRaf) {
      cancelAnimationFrame(this.tutorialHandRaf);
      this.tutorialHandRaf = 0;
    }
    this.tutorialHandLastTs = 0;
  }

  private advanceTutorialHand(dt: number): void {
    const CYCLE_DURATION = 2.85;
    this.tutorialHandCycleTime = (this.tutorialHandCycleTime + Math.max(0, dt)) % CYCLE_DURATION;
    this.renderTutorialHandFrame();
  }

  private renderTutorialHandFrame(): void {
    if (!this.playableTutorialActive || this.screen !== 'playing' || this.tutorialHandPaused) {
      return;
    }
    if (!this.tutorialHandPoints && !this.measureTutorialHandPoints()) {
      return;
    }
    const pts = this.tutorialHandPoints;
    const coords = this.tutorialHandTargetCoords;
    if (!pts || !coords || coords.length === 0) return;

    const t = this.tutorialHandCycleTime;
    const ENTER_END = 0.42;
    const PRESS_END = 0.80;
    const DRAG_END = 2.02;
    const HOLD_END = 2.42;
    const CYCLE_END = 2.85;

    const easeOutCubic = (u: number): number => 1 - Math.pow(1 - u, 3);
    const easeInOutCubic = (u: number): number =>
      u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;

    // Gentle approach vector so the hand visibly comes onto the first letter
    const enterDx = 34;
    const enterDy = 40;
    const wordDx = pts.x2 - pts.x1;
    const wordDy = pts.y2 - pts.y1;
    const dragTiltDeg = Math.max(-12, Math.min(12, wordDx * 0.045));

    let hx = pts.x1;
    let hy = pts.y1;
    let handScale = 1.0;
    let handOpacity = 1.0;
    let handRotate = 0;

    let rippleOpacity = 0;
    let rippleScale = 0.45;
    let touchDotOpacity = 0;
    let touchDotScale = 0.8;

    let trailProgress = -1; // < 0 means no trail yet
    let trailOpacity = 0;
    let sweptCount = 0;

    if (t < ENTER_END) {
      // Phase 1: Hand smoothly enters onto the grid toward the first letter
      const u = easeOutCubic(t / ENTER_END);
      hx = pts.x1 + enterDx * (1 - u);
      hy = pts.y1 + enterDy * (1 - u);
      handScale = 1.15 - 0.11 * u;
      handOpacity = Math.min(1, u * 1.35);
      handRotate = -10 * (1 - u);
      sweptCount = 0;
    } else if (t < PRESS_END) {
      // Phase 2: Brief tap/press pulse on the first letter with expanding ring
      const u = (t - ENTER_END) / (PRESS_END - ENTER_END);
      const pressEase = easeOutCubic(Math.min(1, u * 1.4));
      hx = pts.x1;
      hy = pts.y1 + 2.5 * pressEase;
      handScale = 1.04 - 0.16 * pressEase;
      handOpacity = 1;
      handRotate = 0;

      rippleScale = 0.45 + 1.35 * easeOutCubic(u);
      rippleOpacity = Math.sin(u * Math.PI) * 0.92;
      touchDotOpacity = 0.9 * pressEase;
      touchDotScale = 0.85 + 0.25 * pressEase;

      trailProgress = 0;
      trailOpacity = 0.85 * pressEase;
      sweptCount = 1;
    } else if (t < DRAG_END) {
      // Phase 3: Smooth drag across the exact answer tiles with soft highlight trail
      const rawU = (t - PRESS_END) / (DRAG_END - PRESS_END);
      const u = easeInOutCubic(rawU);
      hx = pts.x1 + wordDx * u;
      hy = pts.y1 + wordDy * u + 2.0;
      handScale = 0.89;
      handOpacity = 1;
      handRotate = dragTiltDeg * Math.sin(rawU * Math.PI);

      // Gentle lingering ripple fade at start during early drag
      if (rawU < 0.2) {
        const ru = rawU / 0.2;
        rippleScale = 1.8 + 0.25 * ru;
        rippleOpacity = (1 - ru) * 0.2;
      }
      touchDotOpacity = 0.95;
      touchDotScale = 1.05;

      trailProgress = u;
      trailOpacity = 0.96;
      sweptCount = Math.min(coords.length, Math.max(1, Math.floor(u * (coords.length - 1) + 0.45) + 1));
    } else if (t < HOLD_END) {
      // Phase 4: Brief hold & lift at final letter so the player sees the complete word
      const u = (t - DRAG_END) / (HOLD_END - DRAG_END);
      const lift = easeOutCubic(u);
      hx = pts.x2;
      hy = pts.y2 + 2.0 * (1 - lift);
      handScale = 0.89 + 0.16 * lift;
      handOpacity = 1;
      handRotate = 0;

      touchDotOpacity = Math.max(0, 0.9 * (1 - lift * 1.4));
      touchDotScale = 1.05 + 0.35 * lift;

      trailProgress = 1;
      trailOpacity = 0.96 - 0.14 * lift;
      sweptCount = coords.length;
    } else {
      // Phase 5: Gentle fade-out before looping again
      const u = (t - HOLD_END) / (CYCLE_END - HOLD_END);
      const fade = 1 - easeOutCubic(u);
      hx = pts.x2 + 12 * u;
      hy = pts.y2 + 14 * u;
      handScale = 1.05 + 0.04 * u;
      handOpacity = fade;
      handRotate = 4 * u;

      trailProgress = 1;
      trailOpacity = 0.82 * fade;
      sweptCount = u < 0.45 ? coords.length : 0;
    }

    // Apply transforms to pointer hand, tap/press ripple, and fingertip touch dot
    this.tutorialHandPointer.style.opacity = handOpacity.toFixed(3);
    this.tutorialHandPointer.style.transform = `translate3d(${hx.toFixed(1)}px, ${hy.toFixed(1)}px, 0) scale(${handScale.toFixed(3)}) rotate(${handRotate.toFixed(1)}deg)`;

    this.tutorialHandRipple.style.opacity = rippleOpacity.toFixed(3);
    this.tutorialHandRipple.style.transform = `translate3d(${pts.x1.toFixed(1)}px, ${pts.y1.toFixed(1)}px, 0) scale(${rippleScale.toFixed(3)})`;

    if (this.tutorialHandTouchDot) {
      this.tutorialHandTouchDot.style.opacity = touchDotOpacity.toFixed(3);
      this.tutorialHandTouchDot.style.transform = `translate3d(${hx.toFixed(1)}px, ${hy.toFixed(1)}px, 0) scale(${touchDotScale.toFixed(3)})`;
    }

    if (sweptCount !== this.tutorialHandLastSweptCount) {
      this.tutorialHandLastSweptCount = sweptCount;
      this.gridView.setTutorialSweptCoords(coords, sweptCount);
    }

    this.renderTutorialTrailSvg(pts, trailProgress, trailOpacity);
  }

  private renderTutorialTrailSvg(
    pts: { x1: number; y1: number; x2: number; y2: number; tileSize: number; boardW: number; boardH: number },
    progress: number,
    opacity: number,
  ): void {
    const svg = this.tutorialHandTrailSvg;
    if (!svg) return;
    if (progress < 0 || opacity <= 0.01) {
      if (svg.childNodes.length > 0) svg.innerHTML = '';
      return;
    }

    svg.setAttribute('viewBox', `0 0 ${pts.boardW.toFixed(1)} ${pts.boardH.toFixed(1)}`);

    const cx2 = pts.x1 + (pts.x2 - pts.x1) * progress;
    const cy2 = pts.y1 + (pts.y2 - pts.y1) * progress;
    const pillW = Math.max(20, pts.tileSize * 0.78);
    const outerW = pillW + Math.max(5, pillW * 0.18);
    const isDark = this.save.settings.darkMode;

    const glowStroke = isDark ? 'rgba(130, 198, 255, 0.34)' : 'rgba(104, 180, 248, 0.32)';
    const borderStroke = isDark ? 'rgba(156, 214, 255, 0.72)' : 'rgba(92, 166, 240, 0.65)';
    const fillStroke = isDark ? 'rgba(120, 192, 255, 0.44)' : 'rgba(138, 204, 255, 0.44)';

    const parts: string[] = [];
    parts.push(`<g opacity="${opacity.toFixed(3)}">`);

    if (progress <= 0.015) {
      parts.push(
        `<circle cx="${pts.x1.toFixed(1)}" cy="${pts.y1.toFixed(1)}" r="${(outerW * 0.5).toFixed(1)}" fill="${glowStroke}"/>`,
      );
      parts.push(
        `<circle cx="${pts.x1.toFixed(1)}" cy="${pts.y1.toFixed(1)}" r="${(pillW * 0.5).toFixed(1)}" fill="${fillStroke}" stroke="${borderStroke}" stroke-width="2"/>`,
      );
    } else {
      parts.push(
        `<line x1="${pts.x1.toFixed(1)}" y1="${pts.y1.toFixed(1)}" x2="${cx2.toFixed(1)}" y2="${cy2.toFixed(1)}" stroke="${glowStroke}" stroke-width="${outerW.toFixed(1)}" stroke-linecap="round"/>`,
      );
      parts.push(
        `<line x1="${pts.x1.toFixed(1)}" y1="${pts.y1.toFixed(1)}" x2="${cx2.toFixed(1)}" y2="${cy2.toFixed(1)}" stroke="${borderStroke}" stroke-width="${(pillW + 2.4).toFixed(1)}" stroke-linecap="round" opacity="0.58"/>`,
      );
      parts.push(
        `<line x1="${pts.x1.toFixed(1)}" y1="${pts.y1.toFixed(1)}" x2="${cx2.toFixed(1)}" y2="${cy2.toFixed(1)}" stroke="${fillStroke}" stroke-width="${pillW.toFixed(1)}" stroke-linecap="round"/>`,
      );

      // Soft sparkle accents along the swept highlight trail
      const dx = cx2 - pts.x1;
      const dy = cy2 - pts.y1;
      const dist = Math.hypot(dx, dy);
      if (dist > 18) {
        const sparkSteps = [0.25, 0.58, 0.86];
        for (let i = 0; i < sparkSteps.length; i++) {
          const st = sparkSteps[i];
          const sx = pts.x1 + dx * st + (i === 1 ? -4.5 : 4.2);
          const sy = pts.y1 + dy * st + (i === 1 ? 4.5 : -4.2);
          const r = i === 1 ? 2.6 : 2.0;
          parts.push(
            `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${r}" fill="#FFFFFF" opacity="0.88"/>`,
          );
        }
      }
    }

    parts.push('</g>');
    svg.innerHTML = parts.join('');
  }

  private cancelActiveAd(): void {
    if (this.adInterval) {
      window.clearInterval(this.adInterval);
      this.adInterval = 0;
    }
    this.adActive = false;
    this.btnAdClaim.onclick = null;
    this.btnAdClaim.disabled = true;
    this.closeModal(this.modalAd);
  }

  private showSimulatedAd(
    kind: 'rewarded' | 'interstitial',
    reason: string,
    onDone: (rewarded: boolean) => void,
  ): void {
    if (this.adActive) return;
    window.clearTimeout(this.pendingInterstitialTimer);
    this.pendingInterstitialTimer = 0;
    this.adActive = true;
    this.gridView.resetDrag();

    this.adTitle.textContent = kind === 'rewarded' ? reason : 'Cosy Sponsor Break';
    this.adDesc.textContent =
      kind === 'rewarded'
        ? 'Reward unlocks in a moment… (AdMob SDK Hook)'
        : 'Returning to WordSpin in a moment…';
    this.adProgressFill.style.width = '0%';
    this.btnAdClaim.disabled = true;
    this.btnAdClaim.onclick = null;
    this.btnAdClaim.textContent = 'Please wait…';
    this.openModal(this.modalAd);

    let pct = 0;
    this.adInterval = window.setInterval(() => {
      pct += 10;
      this.adProgressFill.style.width = `${Math.min(100, pct)}%`;
      if (pct >= 100) {
        window.clearInterval(this.adInterval);
        this.adInterval = 0;
        this.btnAdClaim.disabled = false;
        this.btnAdClaim.textContent = kind === 'rewarded' ? 'Claim Reward ✨' : 'Continue';
        this.btnAdClaim.onclick = () => {
          this.btnAdClaim.onclick = null;
          this.btnAdClaim.disabled = true;
          this.adActive = false;
          this.audio.playTap();
          this.closeModal(this.modalAd);
          onDone(true);
        };
      }
    }, 110);
  }

  private hasOpenModal(): boolean {
    return (
      !this.modalSettings.hidden ||
      !this.modalInfo.hidden ||
      !this.modalComplete.hidden ||
      !this.modalFtueComplete.hidden ||
      !this.modalChapterComplete.hidden ||
      !this.modalDaily.hidden ||
      !this.modalActivities.hidden ||
      !this.modalStats.hidden ||
      !this.modalPowerup.hidden ||
      !this.modalSpin.hidden ||
      !this.modalAd.hidden ||
      !this.modalTutorial.hidden
    );
  }

  private openModal(el: HTMLElement): void {
    this.gridView.resetDrag();
    el.hidden = false;
  }

  private closeModal(el: HTMLElement): void {
    el.hidden = true;
  }

  private closeAllModals(): void {
    this.cancelActiveAd();
    this.pendingCongratsOnNext = null;
    this.closeModal(this.modalSettings);
    this.closeModal(this.modalInfo);
    this.closeModal(this.modalComplete);
    this.closeModal(this.modalFtueComplete);
    this.closeModal(this.modalChapterComplete);
    this.closeModal(this.modalDaily);
    this.closeModal(this.modalActivities);
    this.closeModal(this.modalStats);
    this.closeModal(this.modalPowerup);
    this.closeModal(this.modalSpin);
    this.closeModal(this.modalTutorial);
  }

  private clearPendingTimers(): void {
    if (this.pendingInterstitialTimer) {
      window.clearTimeout(this.pendingInterstitialTimer);
      this.pendingInterstitialTimer = 0;
    }
    if (this.congratsFireworkTimer) {
      window.clearTimeout(this.congratsFireworkTimer);
      this.congratsFireworkTimer = 0;
    }
    if (this.giftCongratsTimer) {
      window.clearTimeout(this.giftCongratsTimer);
      this.giftCongratsTimer = 0;
    }
    if (this.bearCheerTimer) {
      window.clearTimeout(this.bearCheerTimer);
      this.bearCheerTimer = 0;
    }
    if (this.homeBearTimer) {
      window.clearTimeout(this.homeBearTimer);
      this.homeBearTimer = 0;
    }
    if (this.spinTimer) {
      window.clearTimeout(this.spinTimer);
      this.spinTimer = 0;
      this.isSpinning = false;
    }
    if (this.spinTickInterval) {
      window.clearInterval(this.spinTickInterval);
      this.spinTickInterval = 0;
    }
    if (this.giftBurstTimer) {
      window.clearTimeout(this.giftBurstTimer);
      this.giftBurstTimer = 0;
      this.giftRevealLocked = false;
    }
    if (this.giftUnpickedTimer) {
      window.clearTimeout(this.giftUnpickedTimer);
      this.giftUnpickedTimer = 0;
    }
    if (this.tutorialHandResumeTimer) {
      window.clearTimeout(this.tutorialHandResumeTimer);
      this.tutorialHandResumeTimer = 0;
    }
    for (const id of this.pendingCollapseTimers) {
      window.clearTimeout(id);
    }
    this.pendingCollapseTimers.clear();
  }

  private hideToast(): void {
    window.clearTimeout(this.toastTimer);
    this.toastTimer = 0;
    this.toastEl.classList.remove('is-shown');
  }

  private showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-shown');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-shown');
    }, 2400);
  }

  private startTimer(): void {
    this.stopTimer();
    this.timerHandle = window.setInterval(() => {
      if (!this.paused && this.screen === 'playing') {
        this.elapsedSec += 1;
      }
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timerHandle) {
      window.clearInterval(this.timerHandle);
      this.timerHandle = 0;
    }
  }

  private buildSaveSnapshot(): SaveData {
    this.save.activeBackdropScene = this.activeBackdropScene;
    const isTutorialReplay = this.playableTutorialActive && !this.playableTutorialIsFirstLaunch;
    if (
      this.levelData &&
      this.screen === 'playing' &&
      !this.isDailyChallengeMode &&
      !this.isMysteryThemeMode &&
      !isTutorialReplay
    ) {
      this.save.inProgress = {
        level: this.levelData.config.level,
        foundWordIds: this.levelData.words.filter((w) => w.found).map((w) => w.id),
        zappedCells: Array.from(this.zappedCells),
        spotlightCells: Array.from(this.spotlightCells),
        zapUsesThisLevel: this.zapUsesThisLevel,
        hintsUsedThisLevel: this.hintsUsedThisLevel,
        elapsedSec: this.elapsedSec,
        activeLayer: this.activeLayer,
        extraClueUnlocked: this.extraClueUnlocked,
        roundOffset: this.currentRoundOffset,
        themeId: this.levelData.themeId,
        themeTitle: this.levelData.themeTitle,
        backdropScene: this.activeBackdropScene,
        grid: this.levelData.grid.map((row) => [...row]),
        words: this.levelData.words.map((w) => ({
          ...w,
          coords: w.coords.map((pt) => ({ ...pt })),
        })),
      };
    }
    return structuredClone(this.save);
  }

  private saveNow(): void {
    persistSaveData(this.buildSaveSnapshot());
  }

  private syncWindowHandleState(): void {
    if (!window.game) return;
    const found = this.levelData ? this.levelData.words.filter((w) => w.found).length : 0;
    const total = this.levelData ? this.levelData.words.length : 0;
    const maxZaps = this.getMaxZapsForCurrentLevel();
    window.game.state.screen =
      this.screen === 'playing'
        ? 'playing'
        : this.screen === 'gameover'
          ? 'gameover'
          : 'title';
    window.game.state.score = this.save.coins;
    window.game.state.level =
      this.screen === 'playing' || this.screen === 'gameover'
        ? (this.levelData?.config.level ?? this.save.currentLevel)
        : this.save.currentLevel;
    window.game.state.highestUnlocked = this.save.highestUnlocked;
    window.game.state.coins = this.save.coins;
    window.game.state.gems = this.save.gems;
    window.game.state.hints = this.save.hints;
    window.game.state.extraMysteryGifts = this.save.extraMysteryGifts;
    window.game.state.hintsUsedThisLevel = this.hintsUsedThisLevel;
    window.game.state.hintsMaxThisLevel = this.getMaxHintsForCurrentLevel();
    window.game.state.zapUsesThisLevel = this.zapUsesThisLevel;
    window.game.state.zapUsesMax = maxZaps;
    window.game.state.zapAllowed = maxZaps > 0;
    window.game.state.dailyStreak = this.save.dailyStreak;
    window.game.state.levelsCompletedToday = this.save.levelsCompletedToday;
    window.game.state.dailyRewardClaimedToday = this.save.dailyRewardClaimedToday;
    window.game.state.dailyChallengeUnlocked = this.isDailyChallengeUnlocked();
    window.game.state.dailyChallengeCompletedToday = this.isDailyChallengeCompletedToday();
    window.game.state.isDailyChallengeMode = this.isDailyChallengeMode;
    window.game.state.isMysteryThemeMode = this.isMysteryThemeMode;
    window.game.state.extraSpins = this.save.extraSpins;
    window.game.state.freeSpinAvailable = this.hasFreeSpinToday();
    window.game.state.mysteryThemeLevelsLeft = this.save.mysteryThemeLevelsLeft;
    window.game.state.dailyGiftAvailable = this.getTotalAvailableMysteryGifts() > 0;
    window.game.state.backdropScene = this.activeBackdropScene;
    window.game.state.homeBackdropScene = this.activeBackdropScene;
    window.game.state.puzzleBackground = this.activePuzzleBackground.id;
    window.game.state.puzzleBackgroundDark = this.activePuzzleBackground.isDark;
    window.game.state.tutorialOpen = !this.modalTutorial.hidden || this.playableTutorialActive;
    window.game.state.tutorialCompleted = this.save.tutorialCompleted;
    window.game.state.hasCompletedTutorial = this.save.tutorialCompleted;
    window.game.state.playableTutorialActive = this.playableTutorialActive;
    window.game.state.ftueHudLocked = this.isFtueHudLocked();
    window.game.state.ftueCompleteOpen = !this.modalFtueComplete.hidden;
    window.game.state.shopOpen = this.screen === 'shop';
    window.game.state.giftRoomOpen = this.screen === 'giftroom';
    window.game.state.chapterCompleteOpen = !this.modalChapterComplete.hidden;
    window.game.state.usedWordsCount = this.save.usedWords.length;
    window.game.state.totalThemes = getThemeCount();
    window.game.state.wordsFound = found;
    window.game.state.totalWords = total;
    window.game.state.gridSize = this.levelData?.config.gridSize ?? 6;
    window.game.state.themeTitle = this.levelData?.themeTitle ?? '';
    window.game.state.loadingActive = this.screen === 'loading';
    window.game.state.loadingProgress = Math.min(
      100,
      Math.floor((this.loadingElapsedMs / LOADING_DURATION_MS) * 100),
    );
    window.game.state.soundEnabled = this.audio.isEnabled();
    window.game.state.bgmPlaying = this.audio.isBgmPlaying();
  }

  private registerWindowHandle(): void {
    window.game = {
      state: {
        screen: 'title',
        score: this.save.coins,
        lives: 3,
        level: this.save.currentLevel,
        highestUnlocked: this.save.highestUnlocked,
        coins: this.save.coins,
        gems: this.save.gems,
        hints: this.save.hints,
        extraMysteryGifts: this.save.extraMysteryGifts,
        hintsUsedThisLevel: 0,
        hintsMaxThisLevel: MAX_HINTS_PER_LEVEL,
        zapUsesThisLevel: 0,
        zapUsesMax: MAX_ZAP_DECOYS_PER_LEVEL,
        zapAllowed: true,
        dailyStreak: this.save.dailyStreak,
        levelsCompletedToday: this.save.levelsCompletedToday,
        dailyRewardClaimedToday: this.save.dailyRewardClaimedToday,
        dailyChallengeUnlocked: this.isDailyChallengeUnlocked(),
        dailyChallengeCompletedToday: this.isDailyChallengeCompletedToday(),
        isDailyChallengeMode: false,
        isMysteryThemeMode: false,
        extraSpins: this.save.extraSpins,
        freeSpinAvailable: this.hasFreeSpinToday(),
        mysteryThemeLevelsLeft: this.save.mysteryThemeLevelsLeft,
        dailyGiftAvailable: this.getTotalAvailableMysteryGifts() > 0,
        backdropScene: this.activeBackdropScene,
        homeBackdropScene: this.activeBackdropScene,
        puzzleBackground: this.activePuzzleBackground.id,
        puzzleBackgroundDark: this.activePuzzleBackground.isDark,
        tutorialOpen: false,
        tutorialCompleted: this.save.tutorialCompleted,
        hasCompletedTutorial: this.save.tutorialCompleted,
        playableTutorialActive: false,
        ftueHudLocked: false,
        ftueCompleteOpen: false,
        shopOpen: false,
        giftRoomOpen: false,
        chapterCompleteOpen: false,
        usedWordsCount: this.save.usedWords.length,
        totalThemes: getThemeCount(),
        wordsFound: 0,
        totalWords: 0,
        gridSize: 6,
        themeTitle: '',
        loadingActive: true,
        loadingProgress: 0,
        soundEnabled: this.save.settings.soundEnabled,
        bgmPlaying: false,
        player: { x: 0, y: 0 },
      },
      sim: (seconds: number) => {
        if (this.screen === 'loading' && !this.paused && !this.loadingFinished) {
          this.advanceStartupLoading(Math.max(0, seconds) * 1000);
        } else if (this.screen === 'playing' && !this.paused) {
          this.elapsedSec += Math.max(0, Math.round(seconds));
          if (this.playableTutorialActive && !this.tutorialHandPaused) {
            this.advanceTutorialHand(Math.max(0, seconds));
          }
        }
        this.fx.step(Math.min(0.05, seconds));
        this.fireflies?.step(Math.min(0.05, seconds));
        this.syncWindowHandleState();
      },
      pause: () => {
        this.paused = true;
      },
      resume: () => {
        this.paused = false;
      },
      startLevel: (levelNum?: number) => {
        this.startLevel(levelNum ?? this.save.currentLevel);
      },
      startDailyChallenge: () => this.startDailyChallenge(),
      startMysteryThemeMode: () => this.startMysteryThemeMode(),
      solveNextWord: () => {
        const next = this.getActiveLayerWords().find((w) => !w.found);
        if (!next) return false;
        this.markWordFound(next);
        return true;
      },
      claimDailyReward: () => this.claimDailyReward(),
      unlockToLevel: (levelNum: number) => {
        const clamped = Math.max(1, Math.min(1000, Math.floor(levelNum)));
        this.save.highestUnlocked = Math.max(this.save.highestUnlocked, clamped);
        this.save.currentLevel = clamped;
        this.saveNow();
        this.refreshHomeUI();
        this.syncWindowHandleState();
      },
      selectThemeBackdrop: (sceneId: string) => this.selectThemeBackdrop(sceneId),
      openShop: () => this.openShopScreen(),
      openGiftRoom: () => this.openMysteryGiftRoom(),
    };
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new WordSpinApp();
  void app.init();
});

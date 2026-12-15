export type ScreenMode = 'loading' | 'title' | 'playing' | 'levelmap' | 'gameover' | 'giftroom' | 'shop';

export type DirectionName = 'R' | 'L' | 'D' | 'U' | 'DR' | 'UR' | 'DL' | 'UL';

export interface DirectionVec {
  name: DirectionName;
  dr: number;
  dc: number;
}

export type DifficultyTier = 'easy' | 'medium' | 'hard' | 'impossible';

export interface ClueWord {
  word: string;
  clue: string;
  riddle: string;
}

export interface ThemePack {
  id: string;
  title: string;
  difficulty: DifficultyTier;
  words: ClueWord[];
}

export interface GridCoord {
  r: number;
  c: number;
}

export interface PlacedWord {
  id: number;
  word: string;
  clue: string;
  coords: GridCoord[];
  dir: DirectionName;
  colorIndex: number;
  found: boolean;
  layer: 1 | 2;
}

export interface LevelConfig {
  level: number;
  tierIndex: number;
  tierName: string;
  difficulty: DifficultyTier;
  gridSize: number;
  wordCount: number;
  allowedDirs: DirectionName[];
  useRiddles: boolean;
  prioritizeOverlap: boolean;
  useDecoys: boolean;
  collapsingMode: boolean;
  coinReward: number;
  gemReward: number;
  maxHintsPerLevel: number | null;
  maxZapsPerLevel: number;
  minWordLen: number;
  maxWordLen: number;
  decoyStrength: number;
  backwardBias: number;
}

export interface GeneratedLevel {
  config: LevelConfig;
  themeId: string;
  themeTitle: string;
  grid: string[][];
  words: PlacedWord[];
  layer2Grid?: string[][];
}

export interface SettingsState {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  darkMode: boolean;
}

export interface SavedLevelProgress {
  level: number;
  foundWordIds: number[];
  zappedCells: string[];
  spotlightCells?: string[];
  zapUsesThisLevel?: number;
  hintsUsedThisLevel?: number;
  elapsedSec: number;
  activeLayer: 1 | 2;
  extraClueUnlocked: boolean;
  roundOffset?: number;
  themeId?: string;
  themeTitle?: string;
  backdropScene?: string;
  grid?: string[][];
  words?: PlacedWord[];
}

export interface SaveData {
  schemaVersion: number;
  currentLevel: number;
  highestUnlocked: number;
  coins: number;
  gems: number;
  hints: number;
  extraMysteryGifts: number;
  mysteryThemeCompletedCount: number;
  adsRemoved: boolean;
  levelsCompletedSinceAd: number;
  levelsCompletedToday: number;
  lastPlayDate: string;
  lastStreakDate: string;
  dailyStreak: number;
  dailyRewardClaimedToday: boolean;
  extraSpins: number;
  freeSpinUsedDate: string;
  mysteryThemeLevelsLeft: number;
  dailyGiftClaimedDate: string;
  dailyGiftLastReward: string;
  dailyChallengeCompletedDate: string;
  usedWords: string[];
  usedThemes: string[];
  completedRounds: number;
  starsByLevel: Record<string, number>;
  settings: SettingsState;
  tutorialCompleted: boolean;
  activeBackdropScene: string | null;
  inProgress: SavedLevelProgress | null;
}

export interface AdMobHooksAPI {
  showRewardedAd: (
    onReward: (rewarded: boolean) => void,
    reason?: string,
    forceAd?: boolean,
  ) => void;
  showInterstitialAd: () => void;
}

export interface GameHandle {
  state: {
    screen: 'title' | 'playing' | 'gameover';
    score: number;
    lives: number;
    level: number;
    highestUnlocked: number;
    coins: number;
    gems: number;
    hints: number;
    extraMysteryGifts: number;
    hintsUsedThisLevel: number;
    hintsMaxThisLevel: number | null;
    zapUsesThisLevel: number;
    zapUsesMax: number;
    zapAllowed: boolean;
    dailyStreak: number;
    levelsCompletedToday: number;
    dailyRewardClaimedToday: boolean;
    dailyChallengeUnlocked: boolean;
    dailyChallengeCompletedToday: boolean;
    isDailyChallengeMode: boolean;
    isMysteryThemeMode: boolean;
    extraSpins: number;
    freeSpinAvailable: boolean;
    mysteryThemeLevelsLeft: number;
    dailyGiftAvailable: boolean;
    backdropScene: string;
    homeBackdropScene: string;
    puzzleBackground: string;
    puzzleBackgroundDark: boolean;
    tutorialOpen: boolean;
    tutorialCompleted: boolean;
    hasCompletedTutorial: boolean;
    playableTutorialActive: boolean;
    ftueHudLocked: boolean;
    ftueCompleteOpen: boolean;
    shopOpen: boolean;
    giftRoomOpen: boolean;
    chapterCompleteOpen: boolean;
    usedWordsCount: number;
    totalThemes: number;
    wordsFound: number;
    totalWords: number;
    gridSize: number;
    themeTitle: string;
    loadingActive: boolean;
    loadingProgress: number;
    soundEnabled: boolean;
    bgmPlaying: boolean;
    player: { x: number; y: number };
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startLevel(levelNum?: number): void;
  startDailyChallenge(): boolean;
  startMysteryThemeMode(): boolean;
  solveNextWord(): boolean;
  claimDailyReward(): boolean;
  unlockToLevel(levelNum: number): void;
  selectThemeBackdrop(sceneId: string): boolean;
  openShop(): void;
  openGiftRoom(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    AdMobHooks?: AdMobHooksAPI;
    pillowfort?: {
      storage?: {
        get<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set<T>(key: string, value: T): Promise<T>;
        delete(key: string): Promise<void>;
        clear(): Promise<void>;
        keys(): Promise<string[]>;
        onAutoSave(
          callback: (reason: string) => Record<string, unknown> | unknown | void,
          options?: { intervalMs?: number; key?: string },
        ): () => void;
      };
      gamepad?: unknown;
      multiplayer?: unknown;
    };
  }
}

import type { SaveData } from './types';
import { isValidBackdropSceneId } from './themeBackdrops';

const SAVE_KEY = 'meadowword_save_v1';
const HAS_COMPLETED_TUTORIAL_KEY = 'hasCompletedTutorial';
const memoryFallback = new Map<string, string>();

export const DEFAULT_SAVE: SaveData = {
  schemaVersion: 4,
  currentLevel: 1,
  highestUnlocked: 1,
  coins: 120,
  gems: 20,
  hints: 3,
  extraMysteryGifts: 0,
  mysteryThemeCompletedCount: 0,
  adsRemoved: false,
  levelsCompletedSinceAd: 0,
  levelsCompletedToday: 0,
  lastPlayDate: '',
  lastStreakDate: '',
  dailyStreak: 0,
  dailyRewardClaimedToday: false,
  extraSpins: 0,
  freeSpinUsedDate: '',
  mysteryThemeLevelsLeft: 0,
  dailyGiftClaimedDate: '',
  dailyGiftLastReward: '',
  dailyChallengeCompletedDate: '',
  usedWords: [],
  usedThemes: [],
  completedRounds: 0,
  starsByLevel: {},
  settings: {
    soundEnabled: true,
    hapticsEnabled: true,
    darkMode: false,
  },
  tutorialCompleted: false,
  activeBackdropScene: null,
  inProgress: null,
};

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateKey(date: Date = new Date()): string {
  const prev = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
  return getLocalDateKey(prev);
}

/**
 * Keeps daily goal & streak state aligned with the current local calendar date.
 * Returns true if any field changed.
 */
export function syncDailyProgress(save: SaveData, now: Date = new Date()): boolean {
  const today = getLocalDateKey(now);
  const yesterday = getYesterdayDateKey(now);
  let changed = false;

  if (save.lastPlayDate !== today) {
    save.levelsCompletedToday = 0;
    save.dailyRewardClaimedToday = false;
    save.lastPlayDate = today;
    changed = true;
  }

  if (
    save.dailyStreak > 0 &&
    save.lastStreakDate &&
    save.lastStreakDate !== today &&
    save.lastStreakDate !== yesterday
  ) {
    save.dailyStreak = 0;
    changed = true;
  }

  return changed;
}

function safeLocalStorageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memoryFallback.get(key) ?? null;
  }
}

function safeLocalStorageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    memoryFallback.set(key, value);
  }
}

export function hydrateSave(raw: unknown): SaveData {
  if (!raw || typeof raw !== 'object') {
    const fresh = structuredClone(DEFAULT_SAVE);
    syncDailyProgress(fresh);
    return fresh;
  }
  const obj = raw as Partial<SaveData>;
  const settingsObj = obj.settings && typeof obj.settings === 'object' ? obj.settings : {};
  const clampInt = (val: unknown, fallback: number, min: number, max: number): number => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(val)));
  };

  const highestUnlocked = clampInt(obj.highestUnlocked, DEFAULT_SAVE.highestUnlocked, 1, 1000);
  const currentLevel = clampInt(obj.currentLevel, highestUnlocked, 1, 1000);

  const sanitizedStars: Record<string, number> = {};
  if (obj.starsByLevel && typeof obj.starsByLevel === 'object' && !Array.isArray(obj.starsByLevel)) {
    for (const [k, v] of Object.entries(obj.starsByLevel)) {
      const lvlNum = Number(k);
      if (Number.isInteger(lvlNum) && lvlNum >= 1 && lvlNum <= 1000 && typeof v === 'number' && Number.isFinite(v)) {
        const clampedStars = Math.max(0, Math.min(3, Math.floor(v)));
        if (clampedStars > 0) {
          sanitizedStars[String(lvlNum)] = clampedStars;
        }
      }
    }
  }

  const sanitizeInProgress = (rawIp: unknown): SaveData['inProgress'] => {
    if (!rawIp || typeof rawIp !== 'object' || Array.isArray(rawIp)) return null;
    const ip = rawIp as Partial<NonNullable<SaveData['inProgress']>>;
    const ipLevel = clampInt(ip.level, currentLevel, 1, 1000);

    // Validate saved grid: must be square N×N (4..12) of single uppercase letters
    let validGrid: string[][] | undefined;
    if (
      Array.isArray(ip.grid) &&
      ip.grid.length >= 4 &&
      ip.grid.length <= 12 &&
      ip.grid.every(
        (row) =>
          Array.isArray(row) &&
          row.length === ip.grid!.length &&
          row.every((ch) => typeof ch === 'string' && ch.length === 1),
      )
    ) {
      validGrid = ip.grid.map((row) => [...row]);
    }

    // Validate saved words against validGrid if both are present
    let validWords: NonNullable<SaveData['inProgress']>['words'];
    if (validGrid && Array.isArray(ip.words) && ip.words.length > 0) {
      const size = validGrid.length;
      const seenIds = new Set<number>();
      const cleaned: NonNullable<SaveData['inProgress']>['words'] = [];
      let allValid = true;
      for (const w of ip.words) {
        if (!w || typeof w !== 'object') {
          allValid = false;
          break;
        }
        if (
          typeof w.id !== 'number' ||
          !Number.isFinite(w.id) ||
          seenIds.has(w.id) ||
          typeof w.word !== 'string' ||
          w.word.length < 2 ||
          !Array.isArray(w.coords) ||
          w.coords.length !== w.word.length
        ) {
          allValid = false;
          break;
        }
        let spelled = '';
        let coordsOk = true;
        const cleanCoords: Array<{ r: number; c: number }> = [];
        for (const pt of w.coords) {
          if (
            !pt ||
            typeof pt !== 'object' ||
            typeof pt.r !== 'number' ||
            typeof pt.c !== 'number' ||
            !Number.isInteger(pt.r) ||
            !Number.isInteger(pt.c) ||
            pt.r < 0 ||
            pt.r >= size ||
            pt.c < 0 ||
            pt.c >= size
          ) {
            coordsOk = false;
            break;
          }
          spelled += validGrid[pt.r][pt.c];
          cleanCoords.push({ r: pt.r, c: pt.c });
        }
        if (!coordsOk || spelled !== w.word) {
          allValid = false;
          break;
        }
        seenIds.add(w.id);
        cleaned.push({
          id: w.id,
          word: w.word,
          clue: typeof w.clue === 'string' ? w.clue : w.word,
          coords: cleanCoords,
          dir: w.dir,
          colorIndex: typeof w.colorIndex === 'number' && Number.isFinite(w.colorIndex) ? Math.max(0, Math.floor(w.colorIndex)) : 0,
          found: Boolean(w.found),
          layer: w.layer === 2 ? 2 : 1,
        });
      }
      if (allValid && cleaned.length > 0) {
        validWords = cleaned;
      } else {
        validGrid = undefined;
        validWords = undefined;
      }
    } else {
      validGrid = undefined;
      validWords = undefined;
    }

    const foundWordIds = Array.isArray(ip.foundWordIds)
      ? Array.from(new Set(ip.foundWordIds.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))))
      : [];

    return {
      level: ipLevel,
      foundWordIds,
      zappedCells: Array.isArray(ip.zappedCells)
        ? ip.zappedCells.filter((s): s is string => typeof s === 'string' && /^\d+,\d+$/.test(s))
        : [],
      spotlightCells: Array.isArray(ip.spotlightCells)
        ? ip.spotlightCells.filter((s): s is string => typeof s === 'string' && /^\d+,\d+$/.test(s))
        : [],
      zapUsesThisLevel: clampInt(ip.zapUsesThisLevel, 0, 0, 2),
      hintsUsedThisLevel: clampInt(ip.hintsUsedThisLevel, 0, 0, 3),
      elapsedSec: clampInt(ip.elapsedSec, 0, 0, 86400),
      activeLayer: ip.activeLayer === 2 ? 2 : 1,
      extraClueUnlocked: Boolean(ip.extraClueUnlocked),
      roundOffset: clampInt(ip.roundOffset, 0, 0, 999999),
      themeId: typeof ip.themeId === 'string' ? ip.themeId : undefined,
      themeTitle: typeof ip.themeTitle === 'string' ? ip.themeTitle : undefined,
      backdropScene: isValidBackdropSceneId(ip.backdropScene) ? ip.backdropScene : undefined,
      grid: validGrid,
      words: validWords,
    };
  };

  const hydrated: SaveData = {
    schemaVersion: 4,
    currentLevel,
    highestUnlocked: Math.max(highestUnlocked, currentLevel),
    coins: clampInt(obj.coins, DEFAULT_SAVE.coins, 0, 999999),
    gems: clampInt(obj.gems, DEFAULT_SAVE.gems, 0, 999999),
    hints: clampInt(obj.hints, DEFAULT_SAVE.hints, 0, 999),
    extraMysteryGifts: clampInt(obj.extraMysteryGifts, 0, 0, 999),
    mysteryThemeCompletedCount: clampInt(obj.mysteryThemeCompletedCount, 0, 0, 99999),
    adsRemoved: Boolean(obj.adsRemoved),
    levelsCompletedSinceAd: clampInt(obj.levelsCompletedSinceAd, 0, 0, 100),
    levelsCompletedToday: clampInt(obj.levelsCompletedToday, 0, 0, 999),
    lastPlayDate: typeof obj.lastPlayDate === 'string' ? obj.lastPlayDate : '',
    lastStreakDate: typeof obj.lastStreakDate === 'string' ? obj.lastStreakDate : '',
    dailyStreak: clampInt(obj.dailyStreak, 0, 0, 9999),
    dailyRewardClaimedToday: Boolean(obj.dailyRewardClaimedToday),
    extraSpins: clampInt(obj.extraSpins, 0, 0, 999),
    freeSpinUsedDate: typeof obj.freeSpinUsedDate === 'string' ? obj.freeSpinUsedDate : '',
    mysteryThemeLevelsLeft: clampInt(obj.mysteryThemeLevelsLeft, 0, 0, 99),
    dailyGiftClaimedDate:
      typeof obj.dailyGiftClaimedDate === 'string' ? obj.dailyGiftClaimedDate : '',
    dailyGiftLastReward:
      typeof obj.dailyGiftLastReward === 'string' ? obj.dailyGiftLastReward : '',
    dailyChallengeCompletedDate:
      typeof obj.dailyChallengeCompletedDate === 'string' ? obj.dailyChallengeCompletedDate : '',
    usedWords: Array.isArray(obj.usedWords)
      ? Array.from(
          new Set(obj.usedWords.filter((w): w is string => typeof w === 'string' && w.length > 0)),
        ).slice(-2400)
      : [],
    usedThemes: Array.isArray(obj.usedThemes)
      ? Array.from(
          new Set(obj.usedThemes.filter((t): t is string => typeof t === 'string' && t.length > 0)),
        ).slice(-200)
      : [],
    completedRounds: clampInt(obj.completedRounds, 0, 0, 999999),
    starsByLevel: sanitizedStars,
    settings: {
      soundEnabled:
        typeof (settingsObj as Partial<SaveData['settings']>).soundEnabled === 'boolean'
          ? Boolean((settingsObj as Partial<SaveData['settings']>).soundEnabled)
          : DEFAULT_SAVE.settings.soundEnabled,
      hapticsEnabled:
        typeof (settingsObj as Partial<SaveData['settings']>).hapticsEnabled === 'boolean'
          ? Boolean((settingsObj as Partial<SaveData['settings']>).hapticsEnabled)
          : DEFAULT_SAVE.settings.hapticsEnabled,
      darkMode:
        typeof (settingsObj as Partial<SaveData['settings']>).darkMode === 'boolean'
          ? Boolean((settingsObj as Partial<SaveData['settings']>).darkMode)
          : DEFAULT_SAVE.settings.darkMode,
    },
    tutorialCompleted:
      typeof obj.tutorialCompleted === 'boolean'
        ? obj.tutorialCompleted
        : highestUnlocked > 1 || clampInt(obj.completedRounds, 0, 0, 999999) > 0,
    activeBackdropScene: isValidBackdropSceneId(obj.activeBackdropScene)
      ? obj.activeBackdropScene
      : isValidBackdropSceneId(obj.inProgress?.backdropScene)
        ? obj.inProgress.backdropScene
        : null,
    inProgress: sanitizeInProgress(obj.inProgress),
  };

  syncDailyProgress(hydrated);
  return hydrated;
}

export function getHasCompletedTutorialFlag(): boolean | null {
  const val = safeLocalStorageGet(HAS_COMPLETED_TUTORIAL_KEY);
  if (val === 'true') return true;
  if (val === 'false') return false;
  return null;
}

export function setHasCompletedTutorialFlag(completed: boolean): void {
  const serialized = completed ? 'true' : 'false';
  safeLocalStorageSet(HAS_COMPLETED_TUTORIAL_KEY, serialized);
  const pfStorage = window.pillowfort?.storage;
  if (pfStorage) {
    try {
      void pfStorage.set(HAS_COMPLETED_TUTORIAL_KEY, completed);
    } catch {
      // Continue safely
    }
  }
}

export async function loadSaveData(): Promise<SaveData> {
  const pfStorage = window.pillowfort?.storage;
  const localFlag = getHasCompletedTutorialFlag();
  let hydrated: SaveData | null = null;
  let pfFlag: boolean | null = null;

  if (pfStorage) {
    try {
      const [result, remoteFlag] = await Promise.race([
        Promise.all([
          pfStorage.get<unknown>(SAVE_KEY, null),
          pfStorage.get<unknown>(HAS_COMPLETED_TUTORIAL_KEY, null),
        ]),
        new Promise<[null, null]>((resolve) => setTimeout(() => resolve([null, null]), 600)),
      ]);
      if (typeof remoteFlag === 'boolean') {
        pfFlag = remoteFlag;
      } else if (remoteFlag === 'true' || remoteFlag === 'false') {
        pfFlag = remoteFlag === 'true';
      }
      if (result) {
        hydrated = hydrateSave(result);
      }
    } catch {
      // Fall back safely
    }
  }

  if (!hydrated) {
    const rawStr = safeLocalStorageGet(SAVE_KEY);
    if (rawStr) {
      try {
        hydrated = hydrateSave(JSON.parse(rawStr));
      } catch {
        hydrated = structuredClone(DEFAULT_SAVE);
        syncDailyProgress(hydrated);
      }
    } else {
      hydrated = structuredClone(DEFAULT_SAVE);
      syncDailyProgress(hydrated);
    }
  }

  // Reconcile persistent hasCompletedTutorial flag cleanly
  if (localFlag !== null) {
    hydrated.tutorialCompleted = localFlag;
  } else if (pfFlag !== null) {
    hydrated.tutorialCompleted = pfFlag;
    safeLocalStorageSet(HAS_COMPLETED_TUTORIAL_KEY, pfFlag ? 'true' : 'false');
  } else {
    safeLocalStorageSet(HAS_COMPLETED_TUTORIAL_KEY, hydrated.tutorialCompleted ? 'true' : 'false');
  }

  return hydrated;
}

export function persistSaveData(data: SaveData): void {
  const pfStorage = window.pillowfort?.storage;
  if (pfStorage) {
    try {
      void pfStorage.set(SAVE_KEY, data);
      void pfStorage.set(HAS_COMPLETED_TUTORIAL_KEY, Boolean(data.tutorialCompleted));
    } catch {
      // Continue to fallback
    }
  }
  try {
    safeLocalStorageSet(SAVE_KEY, JSON.stringify(data));
    safeLocalStorageSet(HAS_COMPLETED_TUTORIAL_KEY, data.tutorialCompleted ? 'true' : 'false');
  } catch {
    // Ignore serialization errors
  }
}

export function registerAutoSave(getSnapshot: () => SaveData): () => void {
  const pfStorage = window.pillowfort?.storage;
  if (pfStorage?.onAutoSave) {
    return pfStorage.onAutoSave(
      () => ({
        [SAVE_KEY]: getSnapshot(),
      }),
      { intervalMs: 12000 },
    );
  }
  const onBeforeUnload = () => persistSaveData(getSnapshot());
  window.addEventListener('beforeunload', onBeforeUnload);
  return () => window.removeEventListener('beforeunload', onBeforeUnload);
}

export function triggerHaptic(pattern: number | number[], enabled: boolean): void {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore on unsupported browsers
  }
}

export function setupAdMobHooks(
  isAdsRemoved: () => boolean,
  showSimulatedAdOverlay: (
    kind: 'rewarded' | 'interstitial',
    reason: string,
    onDone: (rewarded: boolean) => void,
  ) => void,
): void {
  /**
   * Global AdMob Hooks for easy Capacitor / Cordova / Android SDK integration.
   * To integrate real Google AdMob:
   * Replace the body of showRewardedAd / showInterstitialAd with your AdMob plugin call.
   */
  window.AdMobHooks = {
    showRewardedAd(
      onReward: (rewarded: boolean) => void,
      reason = 'Rewarded Bonus',
      forceAd = false,
    ) {
      if (isAdsRemoved() && !forceAd) {
        onReward(true);
        return;
      }
      showSimulatedAdOverlay('rewarded', reason, onReward);
    },
    showInterstitialAd() {
      if (isAdsRemoved()) return;
      showSimulatedAdOverlay('interstitial', 'Cosy Break', () => {});
    },
  };
}

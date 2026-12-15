import { ALL_THEMES, getMysteryThemeForRound, getThemeForLevel } from './themes';
import type {
  ClueWord,
  DifficultyTier,
  DirectionName,
  DirectionVec,
  GeneratedLevel,
  GridCoord,
  LevelConfig,
  PlacedWord,
} from './types';

export const DIRECTIONS: Record<DirectionName, DirectionVec> = {
  R: { name: 'R', dr: 0, dc: 1 },
  L: { name: 'L', dr: 0, dc: -1 },
  D: { name: 'D', dr: 1, dc: 0 },
  U: { name: 'U', dr: -1, dc: 0 },
  DR: { name: 'DR', dr: 1, dc: 1 },
  UR: { name: 'UR', dr: -1, dc: 1 },
  DL: { name: 'DL', dr: 1, dc: -1 },
  UL: { name: 'UL', dr: -1, dc: -1 },
};

export const FORWARD_DIRS: DirectionName[] = ['R', 'D', 'DR', 'UR'];
const DIAGONAL_FORWARD_DIRS = new Set<DirectionName>(['DR', 'UR']);
const FORWARD_DIR_SET = new Set<DirectionName>(FORWARD_DIRS);

export function isForwardDirection(dir: DirectionName): boolean {
  return FORWARD_DIR_SET.has(dir);
}

/** Deterministic Mulberry32 PRNG */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function clampLevelNum(levelNum: number): number {
  const safe = Number.isFinite(levelNum) ? Math.floor(levelNum) : 1;
  return Math.max(1, Math.min(1000, safe));
}

export function getDifficultyForLevel(levelNum: number): DifficultyTier {
  const level = clampLevelNum(levelNum);
  if (level <= 20) return 'easy';
  if (level <= 200) return 'medium';
  if (level <= 500) return 'hard';
  return 'impossible';
}

export function getGridSizeForLevel(levelNum: number): number {
  const level = clampLevelNum(levelNum);
  if (level <= 20) return 6;   // 6×6 = 36 letters (Levels 1–20)
  if (level <= 200) return 8;  // 8×8 = 64 letters (Levels 21–200)
  if (level <= 500) return 10; // 10×10 = 100 letters (Levels 201–500)
  return 12;                   // 12×12 = 144 letters (Levels 501–1,000)
}

function getDiagonalBiasForLevel(levelNum: number): number {
  const level = clampLevelNum(levelNum);
  if (level <= 8) return 0;
  if (level <= 20) return 0.1 + ((level - 9) / 11) * 0.08;
  if (level <= 200) return 0.22 + ((level - 21) / 179) * 0.34;
  if (level <= 500) return 0.6 + ((level - 201) / 299) * 0.26;
  return 0.88 + ((level - 501) / 499) * 0.12;
}

export function getLevelConfig(levelNum: number): LevelConfig {
  const level = clampLevelNum(levelNum);
  const difficulty = getDifficultyForLevel(level);
  const gridSize = getGridSizeForLevel(level);
  const useRiddles = level >= 501;

  // Chapter 1: Levels 1–20 (6×6 Grid)
  if (level <= 20) {
    const t = (level - 1) / 19;
    return {
      level,
      tierIndex: 0,
      tierName: 'Chapter 1 • Cosy Meadow',
      difficulty,
      gridSize, // 6×6
      wordCount: level <= 5 ? 4 : level <= 14 ? 5 : 6,
      allowedDirs: level <= 8 ? ['R', 'D'] : [...FORWARD_DIRS],
      useRiddles: false,
      prioritizeOverlap: level >= 10,
      useDecoys: true,
      collapsingMode: false,
      coinReward: 50,
      gemReward: 10,
      maxHintsPerLevel: 3,
      maxZapsPerLevel: 2,
      minWordLen: 3,
      maxWordLen: 6,
      decoyStrength: Number((0.14 + t * 0.1).toFixed(3)),
      backwardBias: 0,
    };
  }

  // Chapter 2: Levels 21–200 (8×8 Grid)
  if (level <= 200) {
    const isUpper = level > 120;
    const t = (level - 21) / 179;
    const wordCount = level <= 60 ? 6 : level <= 120 ? 7 : level <= 170 ? 8 : 9;
    return {
      level,
      tierIndex: 1,
      tierName: isUpper ? 'Emerald Woods' : 'Forest Trail',
      difficulty,
      gridSize, // 8×8
      wordCount,
      allowedDirs: [...FORWARD_DIRS],
      useRiddles: false,
      prioritizeOverlap: level >= 50,
      useDecoys: true,
      collapsingMode: false,
      coinReward: 50,
      gemReward: 10,
      maxHintsPerLevel: 3,
      maxZapsPerLevel: 2,
      minWordLen: isUpper ? 4 : 3,
      maxWordLen: gridSize,
      decoyStrength: Number((0.28 + t * 0.28).toFixed(3)),
      backwardBias: 0,
    };
  }

  // Chapter 3: Levels 201–500 (10×10 Grid)
  if (level <= 500) {
    const isUpper = level > 350;
    const t = (level - 201) / 299;
    const wordCount = level <= 300 ? 9 : level <= 400 ? 10 : 11;
    return {
      level,
      tierIndex: 2,
      tierName: isUpper ? 'Grand Citadel' : 'Tough Labyrinth',
      difficulty,
      gridSize, // 10×10
      wordCount,
      allowedDirs: [...FORWARD_DIRS],
      useRiddles: false,
      prioritizeOverlap: true,
      useDecoys: true,
      collapsingMode: false,
      coinReward: 50,
      gemReward: 10,
      maxHintsPerLevel: 3,
      maxZapsPerLevel: 2,
      minWordLen: isUpper ? 5 : 4,
      maxWordLen: gridSize,
      decoyStrength: Number((0.6 + t * 0.22).toFixed(3)),
      backwardBias: 0,
    };
  }

  // Chapter 4: Levels 501–1,000 (12×12 Grid)
  const isMaster = level >= 800;
  const isApex = level >= 900;
  const t = (level - 501) / 499;
  const wordCount = level < 650 ? 11 : level < 800 ? 12 : level < 920 ? 13 : 14;
  return {
    level,
    tierIndex: 3,
    tierName: isMaster ? 'Master Abyss' : 'Royal Observatory',
    difficulty,
    gridSize, // 12×12
    wordCount,
    allowedDirs: [...FORWARD_DIRS],
    useRiddles,
    prioritizeOverlap: true,
    useDecoys: true,
    collapsingMode: false,
    coinReward: 50,
    gemReward: 10,
    maxHintsPerLevel: isApex ? 2 : 3,
    maxZapsPerLevel: isApex ? 0 : 2,
    minWordLen: level >= 750 ? 6 : 5,
    maxWordLen: gridSize,
    decoyStrength: Number((0.84 + t * 0.14).toFixed(3)),
    backwardBias: 0,
  };
}

const STANDARD_ALPHABET =
  'EEEEEEEEAAAAARRRRRIIIIIOOOOTTTTNNNNSSSSLLLLCCCCUUUUDDDPPPMMMHHHGGGBBBFFYYWWKKVVXZJQ';
const FULL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function createEmptyGrid(size: number): string[][] {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => ''));
}

function tryPlaceWordOnGrid(
  grid: string[][],
  word: string,
  allowedDirs: DirectionName[],
  prioritizeOverlap: boolean,
  diagonalBias: number,
  rng: () => number,
  dirUsage?: Partial<Record<DirectionName, number>>,
): { coords: GridCoord[]; dir: DirectionName } | null {
  const size = grid.length;
  const safeDirs = allowedDirs.filter((d) => isForwardDirection(d));
  const dirs = shuffleWithRng(safeDirs.length > 0 ? safeDirs : FORWARD_DIRS, rng);
  let bestCandidate: { coords: GridCoord[]; dir: DirectionName; score: number } | null = null;

  const candidates: Array<{ r: number; c: number; dir: DirectionName }> = [];
  for (const dir of dirs) {
    const { dr, dc } = DIRECTIONS[dir];
    for (let r = 0; r < size; r++) {
      const endR = r + dr * (word.length - 1);
      if (endR < 0 || endR >= size) continue;
      for (let c = 0; c < size; c++) {
        const endC = c + dc * (word.length - 1);
        if (endC < 0 || endC >= size) continue;
        candidates.push({ r, c, dir });
      }
    }
  }

  const sampled = shuffleWithRng(candidates, rng);
  const limit = Math.min(sampled.length, prioritizeOverlap ? 1100 : 360);

  for (let i = 0; i < limit; i++) {
    const { r, c, dir } = sampled[i];
    const { dr, dc } = DIRECTIONS[dir];
    let overlaps = 0;
    let interiorOverlaps = 0;
    let valid = true;
    const coords: GridCoord[] = [];

    for (let k = 0; k < word.length; k++) {
      const nr = r + dr * k;
      const nc = c + dc * k;
      const existing = grid[nr][nc];
      if (existing !== '' && existing !== word[k]) {
        valid = false;
        break;
      }
      if (existing === word[k]) {
        overlaps++;
        if (k > 0 && k < word.length - 1) {
          interiorOverlaps++;
        }
      }
      coords.push({ r: nr, c: nc });
    }

    if (!valid) continue;
    // Avoid placing a word completely inside another word
    if (overlaps === word.length) continue;

    // Reward forward diagonals (especially up-right UR) on harder levels for genuine scanning challenge
    const dirBonus = DIAGONAL_FORWARD_DIRS.has(dir)
      ? diagonalBias * (dir === 'UR' ? 14 : 11)
      : 0;
    // Penalise over-using any single direction so grids never stack rows of horizontal words
    const usedCount = dirUsage?.[dir] ?? 0;
    const balancePenalty = usedCount * 7.5;
    const score = prioritizeOverlap
      ? overlaps * 24 + interiorOverlaps * 10 + dirBonus - balancePenalty + rng() * 3.2
      : (overlaps === 0 ? 5 : 2) + dirBonus - balancePenalty + rng() * 4;

    if (!bestCandidate || score > bestCandidate.score) {
      bestCandidate = { coords, dir, score };
      if (!prioritizeOverlap && overlaps === 0 && usedCount === 0 && i > 20) break;
      if (prioritizeOverlap && overlaps >= 3 && DIAGONAL_FORWARD_DIRS.has(dir) && usedCount <= 2 && i > 120) break;
    }
  }

  if (!bestCandidate) return null;
  for (let k = 0; k < word.length; k++) {
    const { r, c } = bestCandidate.coords[k];
    grid[r][c] = word[k];
  }
  if (dirUsage) {
    dirUsage[bestCandidate.dir] = (dirUsage[bestCandidate.dir] ?? 0) + 1;
  }
  return { coords: bestCandidate.coords, dir: bestCandidate.dir };
}

/**
 * Plants intentional forward-reading near-miss false starts, false endings,
 * 1-letter-off lookalikes, and interior-swap traps (3–7 letters) of the target words
 * into empty cells in the 4 forward directions so higher levels genuinely test focus
 * and visual scanning without ever reversing word spelling.
 */
function plantNearMissDecoys(
  grid: string[][],
  placedWords: PlacedWord[],
  decoyStrength: number,
  rng: () => number,
): void {
  if (decoyStrength < 0.3 || placedWords.length === 0) return;

  const size = grid.length;
  const attemptsPerWord =
    decoyStrength >= 0.84 ? 16 : decoyStrength >= 0.66 ? 10 : decoyStrength >= 0.48 ? 6 : 3;
  const maxFragLen =
    decoyStrength >= 0.84 ? 7 : decoyStrength >= 0.66 ? 5 : decoyStrength >= 0.48 ? 4 : 3;

  for (const pw of placedWords) {
    const word = pw.word;
    if (word.length < 4) continue;

    for (let a = 0; a < attemptsPerWord; a++) {
      const fragLen = Math.min(
        word.length - 1,
        Math.max(3, 3 + Math.floor(rng() * Math.max(1, maxFragLen - 2))),
      );
      if (fragLen < 3) continue;

      // Cycle between false-start prefixes, near-miss lookalikes, false-end suffixes, and interior-swap traps
      let fragment: string;
      const mode = a % 4;
      if (mode === 0) {
        fragment = word.slice(0, fragLen);
      } else if (mode === 1) {
        const base = word.slice(0, fragLen - 1);
        const origChar = word[fragLen - 1];
        let altChar = STANDARD_ALPHABET[Math.floor(rng() * STANDARD_ALPHABET.length)];
        if (altChar === origChar) {
          altChar = FULL_ALPHABET[(FULL_ALPHABET.indexOf(origChar) + 5) % FULL_ALPHABET.length];
        }
        fragment = base + altChar;
      } else if (mode === 2) {
        fragment = word.slice(word.length - fragLen);
      } else {
        // Interior-swap decoy: keeps the real start & end letters of a slice but swaps an inner letter
        const slice = word.slice(0, fragLen);
        const swapPos = Math.max(1, Math.min(fragLen - 2, Math.floor(fragLen / 2)));
        const origChar = slice[swapPos];
        let altChar = STANDARD_ALPHABET[Math.floor(rng() * STANDARD_ALPHABET.length)];
        if (altChar === origChar) {
          altChar = FULL_ALPHABET[(FULL_ALPHABET.indexOf(origChar) + 9) % FULL_ALPHABET.length];
        }
        fragment = slice.slice(0, swapPos) + altChar + slice.slice(swapPos + 1);
      }

      const dir = FORWARD_DIRS[Math.floor(rng() * FORWARD_DIRS.length)];
      const { dr, dc } = DIRECTIONS[dir];

      const startR = Math.floor(rng() * size);
      const startC = Math.floor(rng() * size);
      const endR = startR + dr * (fragment.length - 1);
      const endC = startC + dc * (fragment.length - 1);
      if (endR < 0 || endR >= size || endC < 0 || endC >= size) continue;

      let canPlace = true;
      let emptyCount = 0;
      for (let k = 0; k < fragment.length; k++) {
        const cur = grid[startR + dr * k][startC + dc * k];
        if (cur !== '' && cur !== fragment[k]) {
          canPlace = false;
          break;
        }
        if (cur === '') emptyCount++;
      }

      if (!canPlace || emptyCount < 2) continue;

      for (let k = 0; k < fragment.length; k++) {
        const nr = startR + dr * k;
        const nc = startC + dc * k;
        if (grid[nr][nc] === '') {
          grid[nr][nc] = fragment[k];
        }
      }
    }
  }
}

function fillGridEmptyCells(
  grid: string[][],
  placedWords: PlacedWord[],
  useDecoys: boolean,
  decoyStrength: number,
  rng: () => number,
): void {
  const size = grid.length;

  // Step 1: Plant multi-letter forward near-miss decoy fragments on Medium / Hard / Master tiers
  if (useDecoys) {
    plantNearMissDecoys(grid, placedWords, decoyStrength, rng);
  }

  // Step 2: Build a pool of decoy letters weighted heavily toward the placed words' prefixes & suffixes
  let decoyPool = '';
  if (useDecoys && placedWords.length > 0) {
    for (const pw of placedWords) {
      decoyPool += pw.word.slice(0, Math.min(3, pw.word.length));
      if (decoyStrength >= 0.6) {
        // Extra weight on opening letters so rare starting letters don't pop out visually
        decoyPool += pw.word.slice(0, Math.min(2, pw.word.length));
      }
      if (pw.word.length >= 5) {
        decoyPool += pw.word.slice(-2);
      }
    }
  }

  // Step 3: Fill all remaining empty cells
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] !== '') continue;
      const roll = rng();
      if (useDecoys && decoyPool.length > 0 && roll < decoyStrength) {
        grid[r][c] = decoyPool[Math.floor(rng() * decoyPool.length)];
      } else if (roll < 0.88) {
        grid[r][c] = STANDARD_ALPHABET[Math.floor(rng() * STANDARD_ALPHABET.length)];
      } else {
        grid[r][c] = FULL_ALPHABET[Math.floor(rng() * FULL_ALPHABET.length)];
      }
    }
  }

  preventAccidentalDuplicates(grid, placedWords, rng);
}

/**
 * Ensures none of the target words accidentally appear a second time
 * (in any direction) inside the scrambled filler or decoy cells.
 */
function preventAccidentalDuplicates(
  grid: string[][],
  placedWords: PlacedWord[],
  rng: () => number,
): void {
  const size = grid.length;
  const protectedKeys = new Set<string>();
  for (const pw of placedWords) {
    for (const pt of pw.coords) {
      protectedKeys.add(`${pt.r},${pt.c}`);
    }
  }

  const allDirs = Object.values(DIRECTIONS);

  for (let pass = 0; pass < 6; pass++) {
    let fixedAny = false;
    for (const pw of placedWords) {
      const word = pw.word;
      const len = word.length;
      const placedStart = pw.coords[0];
      const placedEnd = pw.coords[len - 1];

      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (grid[r][c] !== word[0]) continue;
          for (const { dr, dc } of allDirs) {
            const endR = r + dr * (len - 1);
            const endC = c + dc * (len - 1);
            if (endR < 0 || endR >= size || endC < 0 || endC >= size) continue;

            // Skip only the genuine forward placed instance
            const isExactPlaced =
              r === placedStart.r &&
              c === placedStart.c &&
              endR === placedEnd.r &&
              endC === placedEnd.c;
            if (isExactPlaced) continue;

            let matches = true;
            for (let k = 1; k < len; k++) {
              if (grid[r + dr * k][c + dc * k] !== word[k]) {
                matches = false;
                break;
              }
            }
            if (!matches) continue;

            // Replace one non-protected letter in this accidental duplicate
            for (let k = 0; k < len; k++) {
              const nr = r + dr * k;
              const nc = c + dc * k;
              if (!protectedKeys.has(`${nr},${nc}`)) {
                const oldChar = grid[nr][nc];
                let replacement = FULL_ALPHABET[Math.floor(rng() * FULL_ALPHABET.length)];
                if (replacement === oldChar) {
                  replacement = FULL_ALPHABET[(FULL_ALPHABET.indexOf(oldChar) + 7) % FULL_ALPHABET.length];
                }
                grid[nr][nc] = replacement;
                fixedAny = true;
                break;
              }
            }
          }
        }
      }
    }
    if (!fixedAny) break;
  }
}

export interface GenerateLevelOptions {
  usedWords?: ReadonlySet<string>;
  usedThemes?: ReadonlySet<string>;
  roundOffset?: number;
}

export function generateLevel(
  levelNum: number,
  options: GenerateLevelOptions = {},
): GeneratedLevel {
  const config = getLevelConfig(levelNum);
  const diagonalBias = getDiagonalBiasForLevel(config.level);
  const roundOffset = Math.max(0, Math.floor(options.roundOffset ?? 0));
  const usedWords = options.usedWords ?? new Set<string>();

  const seed =
    ((config.level * 2654435761) ^ ((roundOffset + 1) * 2246822519) ^ 0x9e3779b9) >>> 0;
  const rng = mulberry32(seed);

  // Each level 1..1,000 has its own unique theme from the 1,200+ theme bank.
  const primaryTheme = getThemeForLevel(config.level);

  const maxLen = Math.min(config.maxWordLen, config.gridSize);
  const minLen = config.minWordLen;

  const filterByLen = (list: ClueWord[], minL: number, maxL: number): ClueWord[] =>
    list.filter((w) => w.word.length >= minL && w.word.length <= maxL);

  const pool: ClueWord[] = [];
  const seenWords = new Set<string>();
  const minCandidates = config.wordCount + 14;

  const addFromList = (
    list: ClueWord[],
    minL: number,
    maxL: number,
    excludeUsed: boolean,
    preferLongest: boolean,
  ): void => {
    const filtered = filterByLen(list, minL, maxL);
    const ordered = preferLongest
      ? shuffleWithRng(filtered, rng).sort((a, b) => b.word.length - a.word.length)
      : shuffleWithRng(filtered, rng);
    for (const item of ordered) {
      if (seenWords.has(item.word)) continue;
      if (excludeUsed && usedWords.has(item.word)) continue;
      seenWords.add(item.word);
      pool.push(item);
      if (pool.length >= minCandidates) return;
    }
  };

  const preferLongest = config.level > 140;

  // STRICT THEME FIDELITY FIRST: prioritise words belonging to this level's theme!
  // Pass 1: Fresh unused words matching ideal length for this tier
  addFromList(primaryTheme.words, minLen, maxLen, true, preferLongest);

  // Pass 2: Fresh unused words from the same theme with relaxed length (fits grid)
  if (pool.length < minCandidates) {
    addFromList(primaryTheme.words, 3, config.gridSize, true, preferLongest);
  }

  // Pass 3: Remaining words from the same theme (if some words were seen in earlier rounds)
  if (pool.length < minCandidates) {
    addFromList(primaryTheme.words, 3, config.gridSize, false, preferLongest);
  }

  // Pass 4 (Guaranteed solvability & density across all 1,000 levels):
  // If the primary theme has fewer fitting non-conflicting words than needed for this grid's
  // wordCount (or tight packing needs extra candidates), top up from same-tier themes first,
  // then any compatible themes so every single level 1..1,000 hits its exact wordCount cleanly.
  if (pool.length < config.wordCount + 8) {
    const tierMatches = ALL_THEMES.filter((t) => {
      if (t.id === primaryTheme.id) return false;
      if (config.level <= 20) return t.difficulty === 'easy';
      if (config.level <= 200) return t.difficulty === 'easy' || t.difficulty === 'medium';
      if (config.level <= 500) return t.difficulty === 'hard' || t.difficulty === 'medium';
      return t.difficulty === 'impossible' || t.difficulty === 'hard';
    });
    const startIdx = seed % Math.max(1, tierMatches.length);
    for (let offset = 0; offset < Math.min(24, tierMatches.length); offset++) {
      if (pool.length >= config.wordCount + 12) break;
      const extraTheme = tierMatches[(startIdx + offset) % tierMatches.length];
      addFromList(extraTheme.words, minLen, maxLen, false, preferLongest);
    }
    if (pool.length < config.wordCount + 12) {
      for (let offset = 0; offset < Math.min(24, tierMatches.length); offset++) {
        if (pool.length >= config.wordCount + 14) break;
        const extraTheme = tierMatches[(startIdx + offset) % tierMatches.length];
        addFromList(extraTheme.words, 3, config.gridSize, false, false);
      }
    }
    if (pool.length < config.wordCount + 14) {
      const anyStart = seed % Math.max(1, ALL_THEMES.length);
      for (let offset = 0; offset < Math.min(30, ALL_THEMES.length); offset++) {
        if (pool.length >= config.wordCount + 16) break;
        const extraTheme = ALL_THEMES[(anyStart + offset) % ALL_THEMES.length];
        if (extraTheme.id === primaryTheme.id) continue;
        addFromList(extraTheme.words, 3, config.gridSize, false, false);
      }
    }
  }

  // Place longer words earlier for dense, reliable packing
  const primaryCount = Math.min(pool.length, Math.max(config.wordCount + 6, 18));
  const selectedPool = [
    ...pool.slice(0, primaryCount).sort((a, b) => b.word.length - a.word.length),
    ...pool.slice(primaryCount),
  ];

  const getClueText = (item: ClueWord): string => (config.useRiddles ? item.riddle : item.clue);

  let bestGrid = createEmptyGrid(config.gridSize);
  let bestPlaced: PlacedWord[] = [];

  for (let attempt = 0; attempt < 16; attempt++) {
    const attemptRng = mulberry32((seed + attempt * 1013904223) >>> 0);
    const attemptGrid = createEmptyGrid(config.gridSize);
    const attemptPlaced: PlacedWord[] = [];
    const attemptDirs = attempt >= 3 ? FORWARD_DIRS : config.allowedDirs;
    const orderedPool =
      attempt === 0
        ? selectedPool
        : attempt >= 10
          ? [...pool].sort((a, b) => a.word.length - b.word.length)
          : shuffleWithRng(selectedPool, attemptRng);
    const dirUsage: Partial<Record<DirectionName, number>> = {};
    let nextId = 1;

    for (const item of orderedPool) {
      if (attemptPlaced.length >= config.wordCount) break;
      if (
        attemptPlaced.some(
          (pw) => pw.word.includes(item.word) || item.word.includes(pw.word),
        )
      ) {
        continue;
      }
      const placed = tryPlaceWordOnGrid(
        attemptGrid,
        item.word,
        attemptDirs,
        config.prioritizeOverlap || attempt >= 2,
        diagonalBias,
        attemptRng,
        dirUsage,
      );
      if (placed) {
        attemptPlaced.push({
          id: nextId++,
          word: item.word,
          clue: getClueText(item),
          coords: placed.coords,
          dir: placed.dir,
          colorIndex: (nextId - 2) % 6,
          found: false,
          layer: 1,
        });
      }
    }

    if (attemptPlaced.length > bestPlaced.length) {
      bestGrid = attemptGrid;
      bestPlaced = attemptPlaced;
    }
    if (bestPlaced.length >= config.wordCount) {
      break;
    }
  }

  // Final guaranteed completion pass for ultra-dense boards (e.g. 14 long words on 12×12):
  // keep all primary-theme words already placed in bestGrid and top up remaining slots
  // with compact 3–7 letter words from same-tier/compatible themes.
  if (bestPlaced.length < config.wordCount) {
    const fallbackRng = mulberry32((seed ^ 0x27d4eb2d) >>> 0);
    const compactPool: ClueWord[] = [];
    const seenFallback = new Set<string>(bestPlaced.map((pw) => pw.word));
    const startThemeIdx = seed % Math.max(1, ALL_THEMES.length);
    for (let offset = 0; offset < Math.min(60, ALL_THEMES.length) && compactPool.length < 80; offset++) {
      const t = ALL_THEMES[(startThemeIdx + offset) % ALL_THEMES.length];
      for (const item of t.words) {
        if (item.word.length < 3 || item.word.length > Math.min(7, config.gridSize)) continue;
        if (seenFallback.has(item.word)) continue;
        seenFallback.add(item.word);
        compactPool.push(item);
        if (compactPool.length >= 80) break;
      }
    }
    compactPool.sort((a, b) => a.word.length - b.word.length);
    let nextId = bestPlaced.reduce((m, w) => Math.max(m, w.id), 0) + 1;
    for (const item of compactPool) {
      if (bestPlaced.length >= config.wordCount) break;
      if (bestPlaced.some((pw) => pw.word.includes(item.word) || item.word.includes(pw.word))) {
        continue;
      }
      const placed = tryPlaceWordOnGrid(
        bestGrid,
        item.word,
        FORWARD_DIRS,
        true,
        diagonalBias,
        fallbackRng,
      );
      if (placed) {
        bestPlaced.push({
          id: nextId++,
          word: item.word,
          clue: getClueText(item),
          coords: placed.coords,
          dir: placed.dir,
          colorIndex: (nextId - 2) % 6,
          found: false,
          layer: 1,
        });
      }
    }
  }

  fillGridEmptyCells(bestGrid, bestPlaced, config.useDecoys, config.decoyStrength, rng);

  return {
    config,
    themeId: primaryTheme.id,
    themeTitle: primaryTheme.title,
    grid: bestGrid,
    words: shuffleWithRng(bestPlaced, rng),
  };
}

function hashDateKey(dateKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Generates a deterministic Daily Challenge puzzle seeded by today's calendar date (YYYY-MM-DD).
 */
export function generateDailyChallenge(dateKey: string): GeneratedLevel {
  const safeKey = typeof dateKey === 'string' && dateKey.length > 0 ? dateKey : '2026-01-01';
  const seed = (hashDateKey(`daily_${safeKey}`) ^ 0x517cc1b7) >>> 0;
  const rng = mulberry32(seed);

  const richThemes = ALL_THEMES.filter(
    (t) => t.words.filter((w) => w.word.length >= 3 && w.word.length <= 10).length >= 8,
  );
  const themePool = richThemes.length > 0 ? richThemes : ALL_THEMES;
  const chosenTheme = themePool[seed % themePool.length];

  const config: LevelConfig = {
    level: 0,
    tierIndex: 0,
    tierName: 'Daily Challenge',
    difficulty: 'medium',
    gridSize: 10,
    wordCount: 8,
    allowedDirs: [...FORWARD_DIRS],
    useRiddles: false,
    prioritizeOverlap: true,
    useDecoys: true,
    collapsingMode: false,
    coinReward: 60,
    gemReward: 15,
    maxHintsPerLevel: 3,
    maxZapsPerLevel: 2,
    minWordLen: 4,
    maxWordLen: 10,
    decoyStrength: 0.48,
    backwardBias: 0,
  };

  const seenDaily = new Set<string>();
  const candidates: ClueWord[] = [];
  const pushDaily = (list: ClueWord[]) => {
    for (const w of shuffleWithRng(
      list.filter((item) => item.word.length >= 3 && item.word.length <= config.gridSize),
      rng,
    )) {
      if (seenDaily.has(w.word)) continue;
      seenDaily.add(w.word);
      candidates.push(w);
    }
  };
  pushDaily(chosenTheme.words);
  // Top up if primary theme has heavy substring overlap (e.g. NORTH / NORTHEAST)
  for (let offset = 1; offset <= 10 && candidates.length < config.wordCount + 12; offset++) {
    const extra = themePool[(seed + offset) % themePool.length];
    pushDaily(extra.words);
  }
  const sortedCandidates = [
    ...candidates.slice(0, config.wordCount + 4).sort((a, b) => b.word.length - a.word.length),
    ...candidates.slice(config.wordCount + 4),
  ];

  let bestGrid = createEmptyGrid(config.gridSize);
  let bestPlaced: PlacedWord[] = [];

  for (let attempt = 0; attempt < 12; attempt++) {
    const attemptRng = mulberry32((seed + attempt * 1013904223) >>> 0);
    const attemptGrid = createEmptyGrid(config.gridSize);
    const attemptPlaced: PlacedWord[] = [];
    const ordered = attempt === 0 ? sortedCandidates : shuffleWithRng(sortedCandidates, attemptRng);
    const dirUsage: Partial<Record<DirectionName, number>> = {};
    let nextId = 1;

    for (const item of ordered) {
      if (attemptPlaced.length >= config.wordCount) break;
      if (attemptPlaced.some((pw) => pw.word.includes(item.word) || item.word.includes(pw.word))) {
        continue;
      }
      const placed = tryPlaceWordOnGrid(
        attemptGrid,
        item.word,
        FORWARD_DIRS,
        config.prioritizeOverlap,
        0.5,
        attemptRng,
        dirUsage,
      );
      if (placed) {
        attemptPlaced.push({
          id: nextId++,
          word: item.word,
          clue: item.clue,
          coords: placed.coords,
          dir: placed.dir,
          colorIndex: (nextId - 2) % 6,
          found: false,
          layer: 1,
        });
      }
    }

    if (attemptPlaced.length > bestPlaced.length) {
      bestGrid = attemptGrid;
      bestPlaced = attemptPlaced;
    }
    if (bestPlaced.length >= config.wordCount) {
      break;
    }
  }

  fillGridEmptyCells(bestGrid, bestPlaced, config.useDecoys, config.decoyStrength, rng);

  return {
    config,
    themeId: chosenTheme.id,
    themeTitle: chosenTheme.title,
    grid: bestGrid,
    words: shuffleWithRng(bestPlaced, rng),
  };
}

/**
 * Generates a standalone Mystery Theme puzzle (separate category from Levels 1–1,000).
 */
export function generateMysteryThemeLevel(roundNum: number): GeneratedLevel {
  const safeRound = Number.isFinite(roundNum) ? Math.max(0, Math.floor(roundNum)) : 0;
  const seed = (((safeRound + 1) * 1597334677) ^ 0x85ebca6b) >>> 0;
  const rng = mulberry32(seed);
  const chosenTheme = getMysteryThemeForRound(safeRound);

  const config: LevelConfig = {
    level: -1,
    tierIndex: 0,
    tierName: 'Mystery Theme',
    difficulty: 'medium',
    gridSize: 8,
    wordCount: 7,
    allowedDirs: [...FORWARD_DIRS],
    useRiddles: false,
    prioritizeOverlap: true,
    useDecoys: true,
    collapsingMode: false,
    coinReward: 50,
    gemReward: 10,
    maxHintsPerLevel: 3,
    maxZapsPerLevel: 2,
    minWordLen: 4,
    maxWordLen: 8,
    decoyStrength: 0.38,
    backwardBias: 0,
  };

  const seenMystery = new Set<string>();
  const candidates: ClueWord[] = [];
  const pushMystery = (list: ClueWord[]) => {
    for (const w of shuffleWithRng(
      list.filter((item) => item.word.length >= 3 && item.word.length <= config.gridSize),
      rng,
    )) {
      if (seenMystery.has(w.word)) continue;
      seenMystery.add(w.word);
      candidates.push(w);
    }
  };
  pushMystery(chosenTheme.words);
  for (let offset = 1; offset <= 6 && candidates.length < config.wordCount + 10; offset++) {
    pushMystery(getMysteryThemeForRound(safeRound + offset).words);
  }
  const sortedCandidates = [
    ...candidates.slice(0, config.wordCount + 4).sort((a, b) => b.word.length - a.word.length),
    ...candidates.slice(config.wordCount + 4),
  ];

  let bestGrid = createEmptyGrid(config.gridSize);
  let bestPlaced: PlacedWord[] = [];

  for (let attempt = 0; attempt < 12; attempt++) {
    const attemptRng = mulberry32((seed + attempt * 1013904223) >>> 0);
    const attemptGrid = createEmptyGrid(config.gridSize);
    const attemptPlaced: PlacedWord[] = [];
    const ordered = attempt === 0 ? sortedCandidates : shuffleWithRng(sortedCandidates, attemptRng);
    const dirUsage: Partial<Record<DirectionName, number>> = {};
    let nextId = 1;

    for (const item of ordered) {
      if (attemptPlaced.length >= config.wordCount) break;
      if (attemptPlaced.some((pw) => pw.word.includes(item.word) || item.word.includes(pw.word))) {
        continue;
      }
      const placed = tryPlaceWordOnGrid(
        attemptGrid,
        item.word,
        FORWARD_DIRS,
        config.prioritizeOverlap,
        0.38,
        attemptRng,
        dirUsage,
      );
      if (placed) {
        attemptPlaced.push({
          id: nextId++,
          word: item.word,
          clue: item.clue,
          coords: placed.coords,
          dir: placed.dir,
          colorIndex: (nextId - 2) % 6,
          found: false,
          layer: 1,
        });
      }
    }

    if (attemptPlaced.length > bestPlaced.length) {
      bestGrid = attemptGrid;
      bestPlaced = attemptPlaced;
    }
    if (bestPlaced.length >= config.wordCount) {
      break;
    }
  }

  fillGridEmptyCells(bestGrid, bestPlaced, config.useDecoys, config.decoyStrength, rng);

  return {
    config,
    themeId: chosenTheme.id,
    themeTitle: chosenTheme.title,
    grid: bestGrid,
    words: shuffleWithRng(bestPlaced, rng),
  };
}



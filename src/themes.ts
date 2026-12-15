import { THEMES_A } from './themesA';
import { THEMES_B } from './themesB';
import { THEMES_C } from './themesC';
import { THEMES_D } from './themesD';
import { CATALOG_THEMES_1 } from './themesCatalog1';
import { CATALOG_THEMES_2 } from './themesCatalog2';
import { CATALOG_THEMES_3 } from './themesCatalog3';
import { CATALOG_THEMES_4 } from './themesCatalog4';
import { CATALOG_THEMES_5 } from './themesCatalog5';
import { CURATED_THEMES, MYSTERY_THEME_PACKS } from './themesCurated';
import type { DifficultyTier, ThemePack } from './types';

function normalizeTitleKey(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function dedupeThemes(list: ThemePack[]): ThemePack[] {
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();
  const seenWordSignatures = new Set<string>();
  const out: ThemePack[] = [];
  for (const theme of list) {
    const titleKey = normalizeTitleKey(theme.title);
    if (!titleKey || seenIds.has(theme.id) || seenTitles.has(titleKey)) continue;
    if (theme.words.length === 0) continue;

    // Prevent near-duplicate word sets from appearing twice across levels
    const sig = theme.words
      .map((w) => w.word)
      .slice()
      .sort()
      .slice(0, 6)
      .join('|');
    if (sig && seenWordSignatures.has(sig)) continue;

    seenIds.add(theme.id);
    seenTitles.add(titleKey);
    if (sig) seenWordSignatures.add(sig);
    out.push(theme);
  }
  return out;
}

const RAW_COMBINED: ThemePack[] = [
  ...CURATED_THEMES,
  ...THEMES_A,
  ...THEMES_B,
  ...THEMES_C,
  ...THEMES_D,
  ...CATALOG_THEMES_1,
  ...CATALOG_THEMES_2,
  ...CATALOG_THEMES_3,
  ...CATALOG_THEMES_4,
  ...CATALOG_THEMES_5,
];

export const ALL_THEMES: ThemePack[] = dedupeThemes(RAW_COMBINED);
export { MYSTERY_THEME_PACKS };

export const EASY_THEMES: ThemePack[] = ALL_THEMES.filter((t) => t.difficulty === 'easy');
export const MEDIUM_THEMES: ThemePack[] = ALL_THEMES.filter((t) => t.difficulty === 'medium');
export const HARD_THEMES: ThemePack[] = ALL_THEMES.filter((t) => t.difficulty === 'hard');
export const IMPOSSIBLE_THEMES: ThemePack[] = ALL_THEMES.filter((t) => t.difficulty === 'impossible');

/**
 * Builds a deterministic 1-to-1 assignment of 1,000+ strictly unique, non-repeating themes
 * to levels 1..1,000+:
 * - Levels 1–20 (6×6): Curated opening chapter mixing everyday topics, English grammar
 *   (pronouns, adjectives, verbs), planets, fairy tales, magic, countries, and outdoors.
 * - Levels 21–200 (8×8): Rich mix of grammar, monuments, wonders, countries, states & easy/medium packs.
 * - Levels 201–600 (10×10): Medium & literary/monument/world packs.
 * - Levels 601–1,000 (12×12): Hard & impossible scholarly packs.
 */
function buildLevelThemeSequence(): ThemePack[] {
  const byId = new Map(ALL_THEMES.map((t) => [t.id, t]));
  const assignedIds = new Set<string>();
  const sequence: ThemePack[] = [];

  const pushTheme = (t: ThemePack | undefined): void => {
    if (!t || assignedIds.has(t.id)) return;
    assignedIds.add(t.id);
    sequence.push(t);
  };

  // Curated opening Chapter 1 (Levels 1–20, 6×6) with 3–6 letter words & rich topic diversity
  const openingIds = [
    'easy_ocean',         // Lv. 1: Sea & Beach
    'easy_fruits',        // Lv. 2: Everyday Fruits
    'cur_pronouns',       // Lv. 3: Personal Pronouns (Grammar)
    'easy_animals',       // Lv. 4: Friendly Animals
    'cur_adjectives',     // Lv. 5: Vivid Adjectives (Grammar)
    'cur_planets',        // Lv. 6: Planets & Moons
    'cur_europe_countries', // Lv. 7: European Countries
    'cur_fairy_tales',    // Lv. 8: Fairy Tale Classics
    'cur_verbs',          // Lv. 9: Action Verbs (Grammar)
    'cur_enchanted_magic', // Lv. 10: Enchanted Magic
    'cur_outdoor_trails', // Lv. 11: Outdoor Trails
    'cur_earth_wonders',  // Lv. 12: Wonders of Earth
    'cur_us_states',      // Lv. 13: American States
    'cur_world_capitals', // Lv. 14: World Capitals
    'easy_bakery',        // Lv. 15: Sweet Bakery
    'cur_asia_countries', // Lv. 16: Asian Countries
    'cur_ocean_wonders',  // Lv. 17: Ocean Wonders
    'cur_exclamations',   // Lv. 18: Exclamations (Grammar)
    'cur_camping',        // Lv. 19: Woodland Camp
    'cur_world_nations',  // Lv. 20: World Nations (Chapter 1 Finale!)
  ];
  for (const id of openingIds) {
    pushTheme(byId.get(id));
  }

  // Next curated showcase right at the start of Chapter 2 (8×8, Levels 21+)
  const chapter2CuratedIds = [
    'cur_world_monuments',
    'cur_adverbs',
    'cur_conjunctions',
    'cur_famous_bridges',
    'cur_prepositions',
    'cur_indian_states',
    'cur_poetry',
    'cur_mythical_creatures',
    'cur_cosmos',
    'cur_collective_nouns',
    'cur_historic_castles',
    'cur_grammar_essentials',
    'cur_great_rivers',
    'cur_story_elements',
    'cur_iconic_towers',
    'cur_punctuation',
    'cur_mighty_mountains',
    'cur_book_genres',
    'cur_famous_islands',
    'cur_earthly_marvels',
    'cur_world_museums',
    'cur_rich_synonyms',
    'cur_literary_terms',
    'cur_royal_palaces',
    'cur_ancient_landmarks',
    'cur_sacred_temples',
    'cur_classic_lit',
  ];
  for (const id of chapter2CuratedIds) {
    pushTheme(byId.get(id));
  }

  const fitCount = (t: ThemePack, maxLen: number): number =>
    t.words.filter((w) => w.word.length >= 3 && w.word.length <= maxLen).length;

  const avgWordLen = (t: ThemePack, maxLen: number): number => {
    const fitting = t.words.filter((w) => w.word.length >= 3 && w.word.length <= maxLen);
    if (fitting.length === 0) return 0;
    return fitting.reduce((acc, w) => acc + w.word.length, 0) / fitting.length;
  };

  // Reserve Impossible & hardest 12×12 themes for Levels 900–1,000
  const impossibleReserved: ThemePack[] = [];
  const chapter4Reserved: ThemePack[] = [];
  const reservedIds = new Set<string>();
  const reserveFor = (target: ThemePack[], t: ThemePack): void => {
    if (assignedIds.has(t.id) || reservedIds.has(t.id)) return;
    if (fitCount(t, 12) < 6) return;
    reservedIds.add(t.id);
    target.push(t);
  };

  for (const t of IMPOSSIBLE_THEMES) {
    reserveFor(impossibleReserved, t);
  }
  const hardSortedByRichness = [...HARD_THEMES]
    .filter((t) => fitCount(t, 12) >= 6)
    .sort((a, b) => fitCount(b, 12) * 3 + avgWordLen(b, 12) - (fitCount(a, 12) * 3 + avgWordLen(a, 12)));
  for (const t of hardSortedByRichness) {
    if (impossibleReserved.length >= 101) break;
    reserveFor(impossibleReserved, t);
  }

  // Reserve the hardest, longest-vocabulary 12×12 themes for Levels 501–899 (Hard first, then Medium)
  const chapter4Candidates = [...HARD_THEMES, ...MEDIUM_THEMES]
    .filter((t) => !assignedIds.has(t.id) && !reservedIds.has(t.id) && fitCount(t, 12) >= 8)
    .sort((a, b) => {
      const diffRank = (d: DifficultyTier) => (d === 'hard' ? 1 : 0);
      const diffDelta = diffRank(b.difficulty) - diffRank(a.difficulty);
      if (diffDelta !== 0) return diffDelta;
      const scoreA = avgWordLen(a, 12) * 5 + Math.min(16, fitCount(a, 12)) * 1.5;
      const scoreB = avgWordLen(b, 12) * 5 + Math.min(16, fitCount(b, 12)) * 1.5;
      return scoreB - scoreA;
    });
  for (const t of chapter4Candidates) {
    if (chapter4Reserved.length >= 399) break;
    reserveFor(chapter4Reserved, t);
  }

  const remainingEasy8 = EASY_THEMES.filter(
    (t) => !assignedIds.has(t.id) && !reservedIds.has(t.id) && fitCount(t, 8) >= 5,
  );
  const remainingMedium8 = MEDIUM_THEMES.filter(
    (t) => !assignedIds.has(t.id) && !reservedIds.has(t.id) && fitCount(t, 8) >= 5,
  ).sort((a, b) => fitCount(b, 8) - fitCount(a, 8));

  // Fill Levels 21..200 (8×8) with 8×8-compatible Easy & Medium themes
  for (const t of remainingEasy8) {
    if (sequence.length >= 200) break;
    pushTheme(t);
  }
  for (const t of remainingMedium8) {
    if (sequence.length >= 200) break;
    pushTheme(t);
  }

  // Fill Levels 201..500 (10×10) with Medium, Hard, and Easy 10×10-compatible themes
  const remainingMedium10 = MEDIUM_THEMES.filter(
    (t) => !assignedIds.has(t.id) && !reservedIds.has(t.id) && fitCount(t, 10) >= 6,
  ).sort((a, b) => fitCount(b, 10) - fitCount(a, 10));
  const remainingHard10 = HARD_THEMES.filter(
    (t) => !assignedIds.has(t.id) && !reservedIds.has(t.id) && fitCount(t, 10) >= 6,
  ).sort((a, b) => fitCount(b, 10) - fitCount(a, 10));
  const remainingEasy10 = EASY_THEMES.filter(
    (t) => !assignedIds.has(t.id) && !reservedIds.has(t.id) && fitCount(t, 10) >= 6,
  ).sort((a, b) => fitCount(b, 10) - fitCount(a, 10));

  for (const t of remainingMedium10) {
    if (sequence.length >= 500) break;
    pushTheme(t);
  }
  for (const t of remainingHard10) {
    if (sequence.length >= 500) break;
    pushTheme(t);
  }
  for (const t of remainingEasy10) {
    if (sequence.length >= 500) break;
    pushTheme(t);
  }

  // Fill Levels 501..899 (12×12) with the reserved richest, longest-word Hard/Medium themes
  for (const t of chapter4Reserved) {
    if (sequence.length >= 899) break;
    pushTheme(t);
  }

  const remainingAny12 = [...HARD_THEMES, ...MEDIUM_THEMES, ...EASY_THEMES]
    .filter((t) => !assignedIds.has(t.id) && !reservedIds.has(t.id) && fitCount(t, 12) >= 6)
    .sort((a, b) => fitCount(b, 12) * 2 + avgWordLen(b, 12) - (fitCount(a, 12) * 2 + avgWordLen(a, 12)));
  for (const t of remainingAny12) {
    if (sequence.length >= 899) break;
    pushTheme(t);
  }

  // Fill Levels 900..1,000 with the 101 reserved Impossible & Hardest themes
  for (const t of impossibleReserved) {
    pushTheme(t);
  }

  // Append any remaining unique themes (1,001+)
  for (const t of ALL_THEMES) {
    if (fitCount(t, 12) >= 5) {
      pushTheme(t);
    }
  }

  return sequence;
}

export const LEVEL_THEME_SEQUENCE: ThemePack[] = buildLevelThemeSequence();

export function getThemeForLevel(levelNum: number): ThemePack {
  const safeLevel = Number.isFinite(levelNum) ? Math.floor(levelNum) : 1;
  const idx = Math.max(0, safeLevel - 1) % LEVEL_THEME_SEQUENCE.length;
  return LEVEL_THEME_SEQUENCE[idx];
}

export function getMysteryThemeForRound(roundNum: number): ThemePack {
  const safeRound = Number.isFinite(roundNum) ? Math.floor(roundNum) : 0;
  const idx = Math.max(0, safeRound) % MYSTERY_THEME_PACKS.length;
  return MYSTERY_THEME_PACKS[idx];
}

export function getThemesByDifficulty(difficulty: DifficultyTier): ThemePack[] {
  if (difficulty === 'easy') return EASY_THEMES;
  if (difficulty === 'medium') return MEDIUM_THEMES;
  if (difficulty === 'hard') return HARD_THEMES;
  return IMPOSSIBLE_THEMES;
}

export function getHardAndImpossibleThemes(): ThemePack[] {
  return [...HARD_THEMES, ...IMPOSSIBLE_THEMES];
}

export function getThemeCount(): number {
  return ALL_THEMES.length;
}

export type BackdropSceneId =
  | 'beach'
  | 'ocean'
  | 'home'
  | 'animals'
  | 'garden'
  | 'forest'
  | 'mountain'
  | 'space'
  | 'winter'
  | 'desert'
  | 'city'
  | 'cafe'
  | 'music'
  | 'sports'
  | 'castle'
  | 'science'
  | 'mystery';

export interface BackdropInfo {
  id: BackdropSceneId;
  label: string;
  icon: string;
  isDark: boolean;
  imageUrl: string;
}

const SCENE_META: Record<BackdropSceneId, BackdropInfo> = {
  beach: {
    id: 'beach',
    label: 'Sunlit Shore',
    icon: '🏖️',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_beach.png',
  },
  forest: {
    id: 'forest',
    label: 'Misty Forest',
    icon: '🌲',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_forest.png',
  },
  mountain: {
    id: 'mountain',
    label: 'Mountain Valley',
    icon: '⛰️',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_mountain.png',
  },
  ocean: {
    id: 'ocean',
    label: 'Deep Ocean',
    icon: '🌊',
    isDark: true,
    imageUrl: 'assets/backgrounds/bg_ocean.png',
  },
  home: {
    id: 'home',
    label: 'Cosy Home',
    icon: '🏡',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_home.png',
  },
  animals: {
    id: 'animals',
    label: 'Meadow Friends',
    icon: '🦊',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_animals.png',
  },
  garden: {
    id: 'garden',
    label: 'Blooming Orchard',
    icon: '🌸',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_garden.png',
  },
  space: {
    id: 'space',
    label: 'Starry Galaxy',
    icon: '🌌',
    isDark: true,
    imageUrl: 'assets/backgrounds/bg_space.png',
  },
  winter: {
    id: 'winter',
    label: 'Snowy Peaks',
    icon: '❄️',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_winter.png',
  },
  desert: {
    id: 'desert',
    label: 'Golden Dunes',
    icon: '🏜️',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_desert.png',
  },
  city: {
    id: 'city',
    label: 'Sunlit Town',
    icon: '🏘️',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_city.png',
  },
  cafe: {
    id: 'cafe',
    label: 'Cosy Café',
    icon: '☕',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_cafe.png',
  },
  music: {
    id: 'music',
    label: 'Starlight Stage',
    icon: '🎵',
    isDark: true,
    imageUrl: 'assets/backgrounds/bg_music.png',
  },
  sports: {
    id: 'sports',
    label: 'Sunny Arena',
    icon: '🏅',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_sports.png',
  },
  castle: {
    id: 'castle',
    label: 'Storybook Kingdom',
    icon: '🏰',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_castle.png',
  },
  science: {
    id: 'science',
    label: 'Scholar Study',
    icon: '🔭',
    isDark: false,
    imageUrl: 'assets/backgrounds/bg_science.png',
  },
  mystery: {
    id: 'mystery',
    label: 'Mystery Aurora',
    icon: '✨',
    isDark: true,
    imageUrl: 'assets/backgrounds/bg_mystery.png',
  },
};

export const ALL_BACKDROPS: BackdropInfo[] = Object.values(SCENE_META);

export function isValidBackdropSceneId(val: unknown): val is BackdropSceneId {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(SCENE_META, val);
}

const KEYWORD_RULES: Array<{ scene: BackdropSceneId; pattern: RegExp }> = [
  {
    scene: 'beach',
    pattern:
      /\b(beach|beaches|coast|coastal|island|tropical|surf|surfing|vacation|holiday|resort|seaside|shore|sand|sunshine|summer|palm|shell|shells|lighthouse|harbor|harbour|hawaii|caribbean|cruise|picnic)\b/i,
  },
  {
    scene: 'home',
    pattern:
      /\b(house|houses|household|home|homes|indoor|indoors|interior|room|rooms|furniture|living\s+room|bedroom|bathroom|sofa|couch|chair|table|lamp|rug|carpet|curtain|curtains|clock|decor|chore|chores|appliance|appliances|attic|basement|garage|porch|cottage|apartment|cleaning|laundry|closet|wardrobe|bedding|pillow|blanket|everyday\s+objects|household\s+items|around\s+the\s+house)\b/i,
  },
  {
    scene: 'ocean',
    pattern:
      /\b(ocean|sea|marine|aquatic|underwater|fish|whale|shark|dolphin|coral|reef|river|lake|water|pond|boat|ship|sail|sailing|pirate|nautical|tide|wave|waves|sub|diving|aquarium|octopus|crab)\b/i,
  },
  {
    scene: 'space',
    pattern:
      /\b(space|galaxy|planet|planets|star|stars|astro|astronomy|cosmos|cosmic|moon|lunar|solar|sun|rocket|universe|nebula|comet|meteor|orbit|alien|scifi|sci-fi|constellation|eclipse|telescope|satellite|night\s+sky)\b/i,
  },
  {
    scene: 'winter',
    pattern:
      /\b(winter|snow|snowy|ice|icy|arctic|antarctic|glacier|frost|frozen|christmas|xmas|ski|skiing|sled|penguin|polar|blizzard|cold|chill|cabin)\b/i,
  },
  {
    scene: 'mountain',
    pattern:
      /\b(mountain|mountains|valley|valleys|peak|peaks|summit|ridge|highland|highlands|cliff|cliffs|waterfall|hill|hills|hike|hiking|trail|alps|alpine|rockies)\b/i,
  },
  {
    scene: 'desert',
    pattern:
      /\b(desert|sahara|egypt|egyptian|pyramid|cactus|cacti|oasis|dune|dunes|savanna|savannah|canyon|western|cowboy|volcano|volcanic|lava|fire|flame|heat|arid|camel|safari)\b/i,
  },
  {
    scene: 'animals',
    pattern:
      /\b(animal|animals|wildlife|mammal|mammals|bird|birds|insect|insects|bug|bugs|butterfly|butterflies|reptile|amphibian|dinosaur|dinosaurs|pet|pets|dog|dogs|cat|cats|bear|bears|wolf|deer|fox|rabbit|bunny|squirrel|duck|horse|horses|zoo|fauna|creature|creatures|critter|critters|puppy|kitten)\b/i,
  },
  {
    scene: 'garden',
    pattern:
      /\b(fruit|fruits|vegetable|vegetables|veggie|veggies|flower|flowers|floral|garden|gardening|botany|botanical|plant|plants|herb|herbs|berry|berries|orchard|farm|farming|harvest|spring|blossom|petal|meadow|bloom|seed|rose|tulip|honey|bee)\b/i,
  },
  {
    scene: 'forest',
    pattern:
      /\b(forest|woods|woodland|jungle|rainforest|tree|trees|nature|outdoor|outdoors|camp|camping|park|autumn|fall|leaf|leaves|mushroom|moss|pine|wilderness)\b/i,
  },
  {
    scene: 'cafe',
    pattern:
      /\b(food|foods|cook|cooking|kitchen|bake|baking|bakery|cafe|café|coffee|tea|drink|drinks|beverage|dessert|desserts|cake|candy|sweet|sweets|chocolate|bread|pastry|cheese|pasta|pizza|spice|spices|meal|breakfast|lunch|dinner|snack|snacks|restaurant|chef|culinary|soup|salad|dish|flavor|flavour|taste)\b/i,
  },
  {
    scene: 'music',
    pattern:
      /\b(music|musical|song|songs|instrument|instruments|orchestra|band|jazz|rock|classical|opera|sing|dance|dancing|ballet|art|arts|paint|painting|color|colour|colors|colours|movie|movies|film|cinema|theatre|theater|drama|stage|comedy|festival|party|carnival|circus|photo|photography|design)\b/i,
  },
  {
    scene: 'sports',
    pattern:
      /\b(sport|sports|game|games|ball|soccer|football|basketball|tennis|baseball|golf|cricket|rugby|hockey|swim|swimming|track|field|olympic|olympics|race|racing|fitness|gym|workout|martial|boxing|cycling|bike|chess|board|play|athlete|stadium|team)\b/i,
  },
  {
    scene: 'castle',
    pattern:
      /\b(castle|kingdom|royal|king|queen|knight|medieval|history|historical|ancient|myth|mythology|legend|legends|magic|magical|fantasy|fairy|dragon|wizard|witch|treasure|gem|gems|jewel|crown|empire|rome|roman|greek|greece|viking|renaissance|folklore|fable|hero)\b/i,
  },
  {
    scene: 'city',
    pattern:
      /\b(city|cities|town|urban|country|countries|capital|capitals|world|nation|nations|continent|travel|trip|transport|transportation|vehicle|vehicles|car|cars|train|plane|aviation|airport|building|architecture|office|work|job|jobs|career|profession|clothes|clothing|fashion|shop|shopping|market|money|finance|street|bridge|landmark)\b/i,
  },
  {
    scene: 'science',
    pattern:
      /\b(science|scientific|tech|technology|computer|coding|digital|math|maths|mathematics|geometry|number|numbers|grammar|pronoun|pronouns|verb|verbs|adjective|adjectives|adverb|adverbs|preposition|prepositions|conjunction|conjunctions|noun|nouns|language|vocabulary|book|books|library|school|study|literature|poetry|writing|medicine|medical|body|anatomy|health|chemistry|element|physics|biology|psychology|philosophy|law|legal|economics|logic|weather|time|calendar)\b/i,
  },
];

const FALLBACK_POOL: BackdropSceneId[] = [
  'beach',
  'forest',
  'mountain',
  'home',
  'animals',
  'garden',
  'science',
  'cafe',
  'castle',
  'city',
  'winter',
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function resolveBackdropForTheme(
  themeId: string,
  themeTitle: string,
  isMysteryActive = false,
): BackdropInfo {
  if (isMysteryActive) {
    return SCENE_META.mystery;
  }
  const combined = `${themeTitle} ${themeId.replace(/[_-]+/g, ' ')}`;
  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(combined)) {
      return SCENE_META[rule.scene];
    }
  }
  const idx = hashString(themeTitle || themeId || 'default') % FALLBACK_POOL.length;
  return SCENE_META[FALLBACK_POOL[idx]];
}

export function getBackdropInfo(id: BackdropSceneId): BackdropInfo {
  return SCENE_META[id];
}

/**
 * Lightweight transparent animated SVG atmospheric motes layered subtly
 * over the hand-painted scenic background illustration.
 */
function buildAmbientOverlaySvg(scene: BackdropSceneId): string {
  switch (scene) {
    case 'beach':
      return `
        <svg class="backdrop-ambient-svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g class="bg-twinkle" fill="#FFFDF0" opacity="0.65">
            <circle cx="152" cy="542" r="2.2"/>
            <circle cx="218" cy="558" r="2.6"/>
            <circle cx="288" cy="546" r="2"/>
            <circle cx="195" cy="576" r="1.8"/>
            <circle cx="255" cy="582" r="2.2"/>
          </g>
        </svg>`;

    case 'ocean':
      return `
        <svg class="backdrop-ambient-svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g class="bg-float-up" fill="none" stroke="#C8F8FF" stroke-width="1.5" opacity="0.62">
            <circle cx="68" cy="520" r="5.5"/>
            <circle cx="92" cy="430" r="3.2"/>
            <circle cx="340" cy="495" r="6.5"/>
            <circle cx="312" cy="390" r="3.6"/>
            <circle cx="192" cy="590" r="4.5"/>
          </g>
        </svg>`;

    case 'garden':
      return `
        <svg class="backdrop-ambient-svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g class="bg-float-down" fill="#FFC2D1" opacity="0.82">
            <ellipse cx="62" cy="190" rx="5.2" ry="3" transform="rotate(24 62 190)"/>
            <ellipse cx="358" cy="230" rx="5" ry="2.8" transform="rotate(-22 358 230)"/>
            <ellipse cx="128" cy="340" rx="4.4" ry="2.5" transform="rotate(18 128 340)"/>
            <ellipse cx="310" cy="405" rx="4.8" ry="2.6" transform="rotate(-30 310 405)"/>
            <ellipse cx="76" cy="510" rx="4.5" ry="2.6" transform="rotate(20 76 510)"/>
          </g>
        </svg>`;

    case 'home':
      return `
        <svg class="backdrop-ambient-svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g class="bg-twinkle" fill="#FFF7D6" opacity="0.62">
            <circle cx="158" cy="186" r="2.2"/>
            <circle cx="242" cy="242" r="2.6"/>
            <circle cx="196" cy="312" r="1.9"/>
            <circle cx="268" cy="368" r="2.3"/>
            <circle cx="136" cy="422" r="2"/>
          </g>
        </svg>`;

    case 'animals':
    case 'forest':
    case 'mountain':
      return `
        <svg class="backdrop-ambient-svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g class="bg-twinkle" fill="#FFF9B8" opacity="0.78">
            <circle cx="62" cy="492" r="3.2"/>
            <circle cx="152" cy="552" r="2.4"/>
            <circle cx="348" cy="480" r="3.4"/>
            <circle cx="290" cy="604" r="2.6"/>
            <circle cx="92" cy="642" r="3"/>
          </g>
        </svg>`;

    case 'winter':
      return `
        <svg class="backdrop-ambient-svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g class="bg-float-down" fill="#FFFFFF" opacity="0.88">
            <circle cx="52" cy="112" r="3"/>
            <circle cx="138" cy="176" r="2.2"/>
            <circle cx="242" cy="96" r="2.8"/>
            <circle cx="348" cy="154" r="3.2"/>
            <circle cx="84" cy="312" r="2.5"/>
            <circle cx="326" cy="296" r="2.4"/>
            <circle cx="48" cy="472" r="2.8"/>
            <circle cx="372" cy="456" r="3"/>
          </g>
        </svg>`;

    case 'space':
    case 'mystery':
    case 'music':
      return `
        <svg class="backdrop-ambient-svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g class="bg-twinkle" fill="#FFFBE0" opacity="0.85">
            <circle cx="48" cy="84" r="1.9"/>
            <circle cx="138" cy="66" r="1.5"/>
            <circle cx="244" cy="96" r="2.1"/>
            <circle cx="364" cy="78" r="1.8"/>
            <circle cx="72" cy="248" r="1.7"/>
            <circle cx="352" cy="268" r="2.1"/>
            <circle cx="54" cy="476" r="1.9"/>
            <circle cx="368" cy="452" r="2"/>
          </g>
        </svg>`;

    default:
      return `
        <svg class="backdrop-ambient-svg" viewBox="0 0 420 760" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g class="bg-twinkle" fill="#FFFFFF" opacity="0.52">
            <circle cx="76" cy="162" r="3.2"/>
            <circle cx="344" cy="196" r="3.6"/>
            <circle cx="88" cy="548" r="3"/>
            <circle cx="332" cy="596" r="3.4"/>
          </g>
        </svg>`;
  }
}

export function preloadThemeBackdrops(scenes: BackdropSceneId[]): void {
  for (const scene of scenes) {
    const info = SCENE_META[scene];
    if (!info) continue;
    const img = new Image();
    img.src = info.imageUrl;
  }
}

export function renderBackdropInto(container: HTMLElement | null, scene: BackdropSceneId): void {
  if (!container) return;
  if (container.dataset.scene === scene && container.childElementCount > 0) {
    return;
  }
  const info = SCENE_META[scene] ?? SCENE_META.beach;
  container.dataset.scene = info.id;

  const existingImg = container.querySelector<HTMLImageElement>('.backdrop-img');
  if (!existingImg) {
    container.innerHTML = `
      <img class="backdrop-img" src="${info.imageUrl}" alt="" decoding="async" />
      <div class="backdrop-ambient-slot" aria-hidden="true">${buildAmbientOverlaySvg(info.id)}</div>
      <div class="backdrop-veil ${info.isDark ? 'is-dark' : 'is-light'}" aria-hidden="true"></div>
    `;
    return;
  }

  // Keep the current image visible while the next image loads so theme switches never flash blank
  const nextImg = new Image();
  nextImg.decoding = 'async';
  const applyLoaded = (): void => {
    if (container.dataset.scene !== info.id) return;
    existingImg.src = info.imageUrl;
    const ambientSlot = container.querySelector<HTMLElement>('.backdrop-ambient-slot');
    if (ambientSlot) {
      ambientSlot.innerHTML = buildAmbientOverlaySvg(info.id);
    }
    const veil = container.querySelector<HTMLElement>('.backdrop-veil');
    if (veil) {
      veil.className = `backdrop-veil ${info.isDark ? 'is-dark' : 'is-light'}`;
    }
  };

  nextImg.onload = applyLoaded;
  nextImg.onerror = applyLoaded;
  nextImg.src = info.imageUrl;
  if (nextImg.complete && nextImg.naturalWidth > 0) {
    applyLoaded();
  }
}

export interface PuzzleBackgroundInfo {
  id: string;
  index: number;
  label: string;
  isDark: boolean;
  imageUrl: string;
}

export const PUZZLE_BACKGROUNDS: readonly PuzzleBackgroundInfo[] = [
  { id: 'bg-beach', index: 1, label: 'Sunlit Beach', isDark: false, imageUrl: 'assets/backgrounds/puzzle_bg_beach.jpg' },
  { id: 'bg-cherry', index: 2, label: 'Cherry Blossoms', isDark: false, imageUrl: 'assets/backgrounds/puzzle_bg_cherry.jpg' },
  { id: 'bg-clouds', index: 3, label: 'Pastel Clouds', isDark: false, imageUrl: 'assets/backgrounds/puzzle_bg_clouds.jpg' },
  { id: 'bg-leaves', index: 4, label: 'Watercolour Leaves', isDark: false, imageUrl: 'assets/backgrounds/puzzle_bg_leaves.jpg' },
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffledBlockOrder(blockIndex: number): number[] {
  const order = Array.from({ length: PUZZLE_BACKGROUNDS.length }, (_, i) => i);
  const rng = mulberry32(hashString(`puzzle-bg-block-${blockIndex}`));
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = order[i];
    order[i] = order[j];
    order[j] = tmp;
  }
  return order;
}

/**
 * Deterministically assigns one of the 4 scenic puzzle backgrounds to any level (1..1000+),
 * appearing random across the full 1,000 levels while guaranteeing even distribution
 * and avoiding back-to-back repeats across consecutive levels.
 */
export function pickPuzzleBackgroundForLevel(levelNum: number): PuzzleBackgroundInfo {
  const safeLevel = Math.max(1, Math.floor(levelNum));
  const zeroBased = safeLevel - 1;
  const blockSize = PUZZLE_BACKGROUNDS.length;
  const blockIndex = Math.floor(zeroBased / blockSize);
  const posInBlock = zeroBased % blockSize;

  const order = shuffledBlockOrder(blockIndex);
  if (blockIndex > 0) {
    const prevOrder = shuffledBlockOrder(blockIndex - 1);
    const prevLast = prevOrder[blockSize - 1];
    if (order[0] === prevLast) {
      const tmp = order[0];
      order[0] = order[1];
      order[1] = tmp;
    }
  }

  return PUZZLE_BACKGROUNDS[order[posInBlock]] ?? PUZZLE_BACKGROUNDS[0];
}

export function pickPuzzleBackgroundForKey(seedKey: string): PuzzleBackgroundInfo {
  const idx = hashString(seedKey || 'default') % PUZZLE_BACKGROUNDS.length;
  return PUZZLE_BACKGROUNDS[idx] ?? PUZZLE_BACKGROUNDS[0];
}

export function preloadPuzzleBackgrounds(): void {
  for (const bg of PUZZLE_BACKGROUNDS) {
    const img = new Image();
    img.src = bg.imageUrl;
  }
}


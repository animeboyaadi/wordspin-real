import type { DirectionName, GridCoord, PlacedWord } from './types';

export const PASTEL_PILL_COLORS = [
  { fill: 'rgba(130, 194, 248, 0.42)', stroke: '#6FAEEB', solid: '#B4DAFC' }, // Glossy Sky Drag
  { fill: 'rgba(250, 158, 146, 0.45)', stroke: '#EC8277', solid: '#FFB5A8' }, // Glossy Coral Found
];

export interface GridViewCallbacks {
  onTouchStep: (stepIndex: number, currentWord: string) => void;
  onDragEnd: (coords: GridCoord[], wordText: string) => void;
  onDragStart?: () => void;
  onDragCancel?: () => void;
  canStartDrag?: () => boolean;
}

export class GridView {
  private container: HTMLElement;
  private tilesWrap: HTMLElement;
  private svgLayer: SVGSVGElement;
  private previewPill: HTMLElement;
  private callbacks: GridViewCallbacks;

  private gridSize = 7;
  private gridLetters: string[][] = [];
  private tileEls: HTMLElement[][] = [];
  private foundWords: PlacedWord[] = [];
  private zappedKeys = new Set<string>();
  private spotlightKeys = new Set<string>();
  private poppedKeys = new Set<string>();
  private paletteShift = 0;

  // Pointer drag state
  private dragging = false;
  private activePointerId: number | null = null;
  private startCoord: GridCoord | null = null;
  private selectedCoords: GridCoord[] = [];
  private activeColorIndex = 0;
  private activePillGroup: SVGGElement | null = null;
  private nudgeTimer = 0;
  private intersectTimer = 0;

  constructor(
    container: HTMLElement,
    tilesWrap: HTMLElement,
    svgLayer: SVGSVGElement,
    previewPill: HTMLElement,
    callbacks: GridViewCallbacks,
  ) {
    this.container = container;
    this.tilesWrap = tilesWrap;
    this.svgLayer = svgLayer;
    this.previewPill = previewPill;
    this.callbacks = callbacks;

    this.bindPointerEvents();
  }

  public resetDrag(): void {
    if (this.activePointerId !== null) {
      try {
        if (this.container.hasPointerCapture?.(this.activePointerId)) {
          this.container.releasePointerCapture(this.activePointerId);
        }
      } catch {
        // Ignore if capture already released
      }
    }
    this.dragging = false;
    this.activePointerId = null;
    this.startCoord = null;
    this.clearActiveTileHighlight();
    this.selectedCoords = [];
    this.previewPill.classList.remove('is-visible');
    this.redrawPills();
  }

  public renderGrid(
    letters: string[][],
    foundWords: PlacedWord[],
    zappedKeys: Set<string>,
    spotlightKeys: Set<string>,
    poppedKeys: Set<string>,
    animateDrop = false,
  ): void {
    this.resetDrag();
    window.clearTimeout(this.nudgeTimer);
    window.clearTimeout(this.intersectTimer);
    this.intersectTimer = 0;
    this.gridLetters = letters.map((row) => [...row]);
    this.gridSize = letters.length;
    this.foundWords = foundWords;
    this.zappedKeys = zappedKeys;
    this.spotlightKeys = spotlightKeys;
    this.poppedKeys = poppedKeys;

    this.tilesWrap.innerHTML = '';
    this.tilesWrap.style.setProperty('--grid-size', String(this.gridSize));
    this.tilesWrap.dataset.size = String(this.gridSize);

    this.tileEls = [];
    for (let r = 0; r < this.gridSize; r++) {
      const rowEls: HTMLElement[] = [];
      for (let c = 0; c < this.gridSize; c++) {
        const key = `${r},${c}`;
        const cell = document.createElement('div');
        cell.className = 'letter-tile';
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        cell.textContent = letters[r][c];

        if (zappedKeys.has(key)) {
          cell.classList.add('is-zapped');
        }
        if (spotlightKeys.has(key)) {
          cell.classList.add('is-spotlight');
        }
        if (poppedKeys.has(key)) {
          cell.classList.add('is-popped');
        }
        if (animateDrop) {
          cell.classList.add('tile-pop-in');
          const staggerMs = Math.min(340, (r + c) * 14);
          cell.style.animationDelay = `${staggerMs}ms`;
          cell.addEventListener(
            'animationend',
            () => {
              cell.classList.remove('tile-pop-in');
              cell.style.animationDelay = '';
            },
            { once: true },
          );
        }
        this.tilesWrap.appendChild(cell);
        rowEls.push(cell);
      }
      this.tileEls.push(rowEls);
    }

    this.syncFoundTiles();
    requestAnimationFrame(() => this.redrawPills());
  }

  public setFoundWords(words: PlacedWord[]): void {
    this.foundWords = words;
    this.syncFoundTiles();
    this.redrawPills();
  }

  private syncFoundTiles(): void {
    const foundKeys = new Set<string>();
    for (const pw of this.foundWords) {
      if (!pw.found) continue;
      for (const pt of pw.coords) {
        const key = `${pt.r},${pt.c}`;
        if (!this.poppedKeys.has(key)) {
          foundKeys.add(key);
        }
      }
    }
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        const el = this.tileEls[r]?.[c];
        if (!el) continue;
        el.classList.toggle('is-found', foundKeys.has(`${r},${c}`));
      }
    }
  }

  public addSpotlight(coord: GridCoord): void {
    const key = `${coord.r},${coord.c}`;
    this.spotlightKeys.add(key);
    const el = this.tileEls[coord.r]?.[coord.c];
    if (el) {
      el.classList.add('is-spotlight');
    }
  }

  public clearSpotlightsForWord(coords: GridCoord[]): void {
    for (const pt of coords) {
      const key = `${pt.r},${pt.c}`;
      this.spotlightKeys.delete(key);
      this.tileEls[pt.r]?.[pt.c]?.classList.remove('is-spotlight');
    }
  }

  public setTutorialGuideCoords(coords: GridCoord[] | null): void {
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        this.tileEls[r]?.[c]?.classList.remove('is-tut-guide', 'is-tut-start', 'is-tut-swept');
      }
    }
    if (!coords || coords.length === 0) {
      this.clearIntersectingHighlights();
      return;
    }
    coords.forEach((pt, idx) => {
      const el = this.tileEls[pt.r]?.[pt.c];
      if (!el) return;
      el.classList.add('is-tut-guide');
      if (idx === 0) el.classList.add('is-tut-start');
    });
  }

  public setTutorialSweptCoords(coords: GridCoord[] | null, sweptCount: number): void {
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        this.tileEls[r]?.[c]?.classList.remove('is-tut-swept');
      }
    }
    if (!coords || sweptCount <= 0) return;
    const limit = Math.min(coords.length, sweptCount);
    for (let i = 0; i < limit; i++) {
      const pt = coords[i];
      this.tileEls[pt.r]?.[pt.c]?.classList.add('is-tut-swept');
    }
  }

  public getTileSize(): number {
    const first = this.tileEls[0]?.[0];
    if (!first) return 44;
    const r = first.getBoundingClientRect();
    return Math.max(24, Math.min(r.width, r.height));
  }

  public highlightIntersectingCells(coords: GridCoord[], durationMs = 2400): void {
    this.clearIntersectingHighlights();
    if (coords.length === 0) return;
    const highlighted: HTMLElement[] = [];
    for (const pt of coords) {
      const el = this.tileEls[pt.r]?.[pt.c];
      if (!el) continue;
      el.classList.remove('is-tut-intersect');
      void el.offsetWidth;
      el.classList.add('is-tut-intersect');
      highlighted.push(el);
    }
    if (highlighted.length > 0) {
      this.intersectTimer = window.setTimeout(() => {
        this.intersectTimer = 0;
        for (const el of highlighted) {
          el.classList.remove('is-tut-intersect');
        }
      }, durationMs);
    }
  }

  public clearIntersectingHighlights(): void {
    window.clearTimeout(this.intersectTimer);
    this.intersectTimer = 0;
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        this.tileEls[r]?.[c]?.classList.remove('is-tut-intersect');
      }
    }
  }

  public zapCells(coords: GridCoord[]): void {
    for (const pt of coords) {
      const key = `${pt.r},${pt.c}`;
      this.zappedKeys.add(key);
      const el = this.tileEls[pt.r]?.[pt.c];
      if (el) {
        el.classList.add('is-zapped', 'tile-zap-anim');
      }
    }
  }

  public popCells(coords: GridCoord[]): void {
    for (const pt of coords) {
      const key = `${pt.r},${pt.c}`;
      this.poppedKeys.add(key);
      const el = this.tileEls[pt.r]?.[pt.c];
      if (el) {
        el.classList.add('is-popped');
        el.classList.remove('is-found');
      }
    }
  }

  public bounceWord(coords: GridCoord[]): void {
    coords.forEach((pt, idx) => {
      const el = this.tileEls[pt.r]?.[pt.c];
      if (!el) return;
      el.classList.remove('tile-found-bounce', 'tile-pop-in', 'tile-cascade-in', 'tile-shuffle-wave');
      void el.offsetWidth;
      el.style.animationDelay = `${idx * 42}ms`;
      el.classList.add('tile-found-bounce');
      el.addEventListener(
        'animationend',
        () => {
          el.classList.remove('tile-found-bounce');
          el.style.animationDelay = '';
        },
        { once: true },
      );
    });
  }

  public playShuffleWave(hintNudgeCoords: GridCoord[]): void {
    this.paletteShift = (this.paletteShift + 1) % PASTEL_PILL_COLORS.length;
    this.redrawPills();
    window.clearTimeout(this.nudgeTimer);

    const nudgeSet = new Set(hintNudgeCoords.map((p) => `${p.r},${p.c}`));
    const nudgedEls: HTMLElement[] = [];
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        const el = this.tileEls[r]?.[c];
        if (!el) continue;
        el.classList.remove('tile-shuffle-wave', 'tile-nudge-glow');
        void el.offsetWidth;
        if (!el.classList.contains('is-spotlight')) {
          el.style.animationDelay = `${Math.min(360, (r + c) * 14)}ms`;
          el.classList.add('tile-shuffle-wave');
          el.addEventListener(
            'animationend',
            () => {
              el.classList.remove('tile-shuffle-wave');
              el.style.animationDelay = '';
            },
            { once: true },
          );
        }
        if (nudgeSet.has(`${r},${c}`)) {
          el.classList.add('tile-nudge-glow');
          nudgedEls.push(el);
        }
      }
    }

    if (nudgedEls.length > 0) {
      this.nudgeTimer = window.setTimeout(() => {
        for (const el of nudgedEls) {
          el.classList.remove('tile-nudge-glow');
        }
      }, 1200);
    }
  }

  public getCellCenterRelative(coord: GridCoord, relativeTo: HTMLElement): { x: number; y: number } {
    const el = this.tileEls[coord.r]?.[coord.c];
    if (!el) return { x: 0, y: 0 };
    const cellRect = el.getBoundingClientRect();
    const baseRect = relativeTo.getBoundingClientRect();
    return {
      x: cellRect.left + cellRect.width * 0.5 - baseRect.left,
      y: cellRect.top + cellRect.height * 0.5 - baseRect.top,
    };
  }

  public redrawPills(): void {
    const rect = this.tilesWrap.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    this.svgLayer.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    this.svgLayer.innerHTML = '';

    // Draw smooth active drag connector highlight while selecting;
    // found words render directly as glossy coral-peach tiles with sparkle accents.
    if (this.dragging && this.selectedCoords.length > 0) {
      const palette = PASTEL_PILL_COLORS[0];
      this.activePillGroup = this.createPillSvg(this.selectedCoords, palette.fill, palette.stroke, true);
      if (this.activePillGroup) this.svgLayer.appendChild(this.activePillGroup);
    }
  }

  private createPillSvg(
    coords: GridCoord[],
    fillColor: string,
    strokeColor: string,
    withSparkles: boolean,
  ): SVGGElement | null {
    const firstEl = this.tileEls[coords[0].r]?.[coords[0].c];
    const lastEl = this.tileEls[coords[coords.length - 1].r]?.[coords[coords.length - 1].c];
    if (!firstEl || !lastEl) return null;

    const baseRect = this.tilesWrap.getBoundingClientRect();
    const r1 = firstEl.getBoundingClientRect();
    const r2 = lastEl.getBoundingClientRect();

    const x1 = r1.left + r1.width * 0.5 - baseRect.left;
    const y1 = r1.top + r1.height * 0.5 - baseRect.top;
    const x2 = r2.left + r2.width * 0.5 - baseRect.left;
    const y2 = r2.top + r2.height * 0.5 - baseRect.top;

    const pillThickness = Math.max(10, Math.min(r1.width, r1.height) * 0.84);
    const outlinePad = Math.max(1.5, pillThickness * 0.14);
    const ns = 'http://www.w3.org/2000/svg';
    const g = document.createElementNS(ns, 'g');

    if (coords.length === 1) {
      const circle = document.createElementNS(ns, 'circle');
      circle.setAttribute('cx', String(x1));
      circle.setAttribute('cy', String(y1));
      circle.setAttribute('r', String(pillThickness * 0.5));
      circle.setAttribute('fill', fillColor);
      circle.setAttribute('stroke', strokeColor);
      circle.setAttribute('stroke-width', '1.8');
      g.appendChild(circle);
      return g;
    }

    const lineOuter = document.createElementNS(ns, 'line');
    lineOuter.setAttribute('x1', String(x1));
    lineOuter.setAttribute('y1', String(y1));
    lineOuter.setAttribute('x2', String(x2));
    lineOuter.setAttribute('y2', String(y2));
    lineOuter.setAttribute('stroke', strokeColor);
    lineOuter.setAttribute('stroke-width', String(pillThickness + outlinePad));
    lineOuter.setAttribute('stroke-linecap', 'round');
    lineOuter.setAttribute('opacity', '0.55');
    g.appendChild(lineOuter);

    const lineInner = document.createElementNS(ns, 'line');
    lineInner.setAttribute('x1', String(x1));
    lineInner.setAttribute('y1', String(y1));
    lineInner.setAttribute('x2', String(x2));
    lineInner.setAttribute('y2', String(y2));
    lineInner.setAttribute('stroke', fillColor);
    lineInner.setAttribute('stroke-width', String(pillThickness));
    lineInner.setAttribute('stroke-linecap', 'round');
    g.appendChild(lineInner);

    if (withSparkles && coords.length >= 2) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const offsets = [0.2, 0.55, 0.85];
      const dotR = Math.max(1.4, Math.min(2.4, pillThickness * 0.14));
      for (const t of offsets) {
        const sx = x1 + dx * t + (t === 0.55 ? -4 : 3.5);
        const sy = y1 + dy * t + (t === 0.55 ? 4 : -3.5);
        const dot = document.createElementNS(ns, 'circle');
        dot.setAttribute('cx', String(sx));
        dot.setAttribute('cy', String(sy));
        dot.setAttribute('r', String(dotR));
        dot.setAttribute('fill', '#FFFFFF');
        dot.setAttribute('opacity', '0.9');
        g.appendChild(dot);
      }
    }

    return g;
  }

  private bindPointerEvents(): void {
    this.container.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    const cancelActiveDrag = () => {
      if (!this.dragging) return;
      this.resetDrag();
      this.callbacks.onDragCancel?.();
    };

    this.container.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (this.callbacks.canStartDrag && !this.callbacks.canStartDrag()) {
        if (this.dragging) this.resetDrag();
        return;
      }
      if (this.dragging) {
        this.resetDrag();
      }
      const coord = this.hitTestCoord(e.clientX, e.clientY);
      if (!coord) return;
      if (this.poppedKeys.has(`${coord.r},${coord.c}`)) return;

      e.preventDefault();
      this.dragging = true;
      this.activePointerId = e.pointerId;
      try {
        this.container.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture not available
      }

      this.startCoord = coord;
      this.activeColorIndex = (this.foundWords.filter((w) => w.found).length) % PASTEL_PILL_COLORS.length;
      this.callbacks.onDragStart?.();
      this.updateSelection([coord]);
    });

    this.container.addEventListener('pointermove', (e) => {
      if (!this.dragging || e.pointerId !== this.activePointerId || !this.startCoord) return;
      e.preventDefault();

      const coords = this.computeForgivingLineSelection(this.startCoord, e.clientX, e.clientY);
      if (!this.sameCoordPath(coords, this.selectedCoords)) {
        this.updateSelection(coords);
      }
    });

    const finishDrag = (e: PointerEvent) => {
      if (!this.dragging || e.pointerId !== this.activePointerId) return;
      e.preventDefault();
      const finalCoords = [...this.selectedCoords];
      const finalWord = finalCoords.map((pt) => this.gridLetters[pt.r]?.[pt.c] ?? '').join('');

      this.resetDrag();

      if (finalCoords.length > 0) {
        this.callbacks.onDragEnd(finalCoords, finalWord);
      }
    };

    this.container.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointerup', finishDrag);
    this.container.addEventListener('pointercancel', (e) => {
      if (this.dragging && e.pointerId === this.activePointerId) {
        cancelActiveDrag();
      }
    });
    window.addEventListener('pointercancel', (e) => {
      if (this.dragging && e.pointerId === this.activePointerId) {
        cancelActiveDrag();
      }
    });
    this.container.addEventListener('lostpointercapture', (e) => {
      if (this.dragging && e.pointerId === this.activePointerId) {
        cancelActiveDrag();
      }
    });
    window.addEventListener('blur', cancelActiveDrag);
    window.addEventListener('resize', cancelActiveDrag);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        cancelActiveDrag();
      }
    });
  }

  private hitTestCoord(clientX: number, clientY: number): GridCoord | null {
    const rect = this.tilesWrap.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || this.gridSize <= 0) {
      return null;
    }
    if (
      clientX < rect.left - 10 ||
      clientX > rect.right + 10 ||
      clientY < rect.top - 10 ||
      clientY > rect.bottom + 10
    ) {
      return null;
    }
    const cellW = rect.width / this.gridSize;
    const cellH = rect.height / this.gridSize;
    const c = Math.max(0, Math.min(this.gridSize - 1, Math.floor((clientX - rect.left) / cellW)));
    const r = Math.max(0, Math.min(this.gridSize - 1, Math.floor((clientY - rect.top) / cellH)));
    return { r, c };
  }

  /**
   * 8-direction ray projection with generous diagonal forgiveness tolerance:
   * computes vector from start tile center to pointer, snaps to the nearest of 8 compass axes
   * (every 45°), and projects distance onto that axis so diagonal drags feel effortless!
   */
  private computeForgivingLineSelection(
    start: GridCoord,
    clientX: number,
    clientY: number,
  ): GridCoord[] {
    const rect = this.tilesWrap.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || this.gridSize <= 0) {
      return [start];
    }
    const cellW = rect.width / this.gridSize;
    const cellH = rect.height / this.gridSize;

    const startX = rect.left + (start.c + 0.5) * cellW;
    const startY = rect.top + (start.r + 0.5) * cellH;
    const dx = clientX - startX;
    const dy = clientY - startY;
    const dist = Math.hypot(dx, dy);

    if (dist < cellW * 0.35) {
      return [start];
    }

    // Snap angle to nearest 45-degree increment (8 directions)
    const angle = Math.atan2(dy, dx);
    const sector = Math.round(angle / (Math.PI / 4));
    const snappedAngle = sector * (Math.PI / 4);
    const dirC = Math.round(Math.cos(snappedAngle));
    const dirR = Math.round(Math.sin(snappedAngle));

    const stepPx = Math.hypot(dirC * cellW, dirR * cellH);
    if (stepPx <= 0) return [start];
    const unitX = (dirC * cellW) / stepPx;
    const unitY = (dirR * cellH) / stepPx;
    const projected = Math.max(0, dx * unitX + dy * unitY);
    const steps = Math.round(projected / stepPx);

    const path: GridCoord[] = [start];
    for (let i = 1; i <= steps; i++) {
      const nr = start.r + dirR * i;
      const nc = start.c + dirC * i;
      if (nr < 0 || nr >= this.gridSize || nc < 0 || nc >= this.gridSize) break;
      if (this.poppedKeys.has(`${nr},${nc}`)) break;
      path.push({ r: nr, c: nc });
    }
    return path;
  }

  private sameCoordPath(a: GridCoord[], b: GridCoord[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i].r !== b[i].r || a[i].c !== b[i].c) return false;
    }
    return true;
  }

  private clearActiveTileHighlight(): void {
    for (const pt of this.selectedCoords) {
      this.tileEls[pt.r]?.[pt.c]?.classList.remove('is-active');
    }
  }

  private updateSelection(coords: GridCoord[]): void {
    this.clearActiveTileHighlight();
    this.selectedCoords = coords;
    for (const pt of coords) {
      this.tileEls[pt.r]?.[pt.c]?.classList.add('is-active');
    }

    const wordText = coords.map((pt) => this.gridLetters[pt.r]?.[pt.c] ?? '').join('');
    this.previewPill.textContent = wordText;
    this.previewPill.classList.toggle('is-visible', wordText.length > 0);

    const palette = PASTEL_PILL_COLORS[(this.activeColorIndex + this.paletteShift) % PASTEL_PILL_COLORS.length];
    this.previewPill.style.backgroundColor = palette.solid;

    this.callbacks.onTouchStep(Math.max(0, coords.length - 1), wordText);
    this.redrawPills();
  }
}

export function describeAllowedDirections(dirs: DirectionName[]): string {
  if (dirs.length <= 2) return 'Across & Down (Forwards)';
  return 'Across, Down & Diagonals (Forwards)';
}

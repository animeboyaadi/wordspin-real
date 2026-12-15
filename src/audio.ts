// Cosy Web Audio API Marimba & Chime Synthesiser + Procedural Cosy BGM Loop

/**
 * Warm rosewood marimba pentatonic scale (12 ascending pitches)
 * spanning F4 -> D6 so even 12-letter drags on 12x12 grids stay warm and mellow.
 */
const MARIMBA_SCALE = [
  349.23, // F4
  392.0,  // G4
  440.0,  // A4
  523.25, // C5
  587.33, // D5
  698.46, // F5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66,// D6
  1396.91,// F6
  1567.98,// G6
];

interface BgmBarChord {
  bass: number;
  pad: number[];
  arp: number[];
  shimmer?: number;
}

/**
 * Peaceful 8-bar cosy chord progression in F major (~70 BPM, 4/4):
 * Fmaj7 -> Dm9 -> Bbmaj7 -> C6add9 -> Am7 -> Dm9 -> Gm9 -> C9sus4
 */
const BGM_PROGRESSION: BgmBarChord[] = [
  {
    bass: 174.61, // F3
    pad: [261.63, 329.63, 349.23, 440.0], // C4 E4 F4 A4
    arp: [349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 587.33, 523.25],
    shimmer: 1046.5, // C6
  },
  {
    bass: 146.83, // D3
    pad: [261.63, 293.66, 329.63, 440.0], // C4 D4 E4 A4
    arp: [293.66, 349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 349.23],
  },
  {
    bass: 116.54, // Bb2
    pad: [233.08, 293.66, 349.23, 440.0], // Bb3 D4 F4 A4
    arp: [349.23, 440.0, 466.16, 587.33, 523.25, 440.0, 349.23, 440.0],
    shimmer: 880.0, // A5
  },
  {
    bass: 130.81, // C3
    pad: [261.63, 293.66, 329.63, 392.0], // C4 D4 E4 G4
    arp: [329.63, 392.0, 523.25, 587.33, 523.25, 392.0, 440.0, 392.0],
  },
  {
    bass: 110.0, // A2
    pad: [261.63, 329.63, 392.0, 440.0], // C4 E4 G4 A4
    arp: [329.63, 392.0, 440.0, 523.25, 659.25, 523.25, 440.0, 392.0],
    shimmer: 1174.66, // D6
  },
  {
    bass: 146.83, // D3
    pad: [261.63, 293.66, 349.23, 440.0], // C4 D4 F4 A4
    arp: [349.23, 440.0, 523.25, 587.33, 440.0, 523.25, 392.0, 349.23],
  },
  {
    bass: 196.0, // G3
    pad: [233.08, 293.66, 349.23, 440.0], // Bb3 D4 F4 A4
    arp: [293.66, 349.23, 440.0, 466.16, 587.33, 523.25, 440.0, 349.23],
    shimmer: 1046.5, // C6
  },
  {
    bass: 130.81, // C3
    pad: [233.08, 293.66, 349.23, 392.0], // Bb3 D4 F4 G4 (C9sus4)
    arp: [329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 349.23, 329.63],
  },
];

const BGM_STEP_SEC = 0.43; // ~70 BPM eighth-note pulse (8 steps per bar, ~27.5s full 8-bar loop)
const BGM_LOOKAHEAD_SEC = 0.28;
const BGM_TICK_MS = 110;
const BGM_TARGET_GAIN = 0.24;

export class CozyAudio {
  private ctx: AudioContext | null = null;
  private bgmBus: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private enabled = true;
  private unlocked = false;
  private bgmTimer: number | null = null;
  private nextStepTime = 0;
  private currentStep = 0;
  private visibilityBound = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  public isBgmPlaying(): boolean {
    return (
      this.enabled &&
      this.unlocked &&
      this.bgmTimer !== null &&
      this.ctx !== null &&
      this.ctx.state !== 'closed'
    );
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!this.ctx || !this.bgmBus || this.ctx.state === 'closed') {
      if (!enabled) this.stopBgmLoop();
      return;
    }

    try {
      const now = this.ctx.currentTime;
      if (enabled && this.unlocked) {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => {});
        }
        this.bgmBus.gain.cancelScheduledValues(now);
        this.bgmBus.gain.setValueAtTime(Math.max(0.0001, this.bgmBus.gain.value), now);
        this.bgmBus.gain.linearRampToValueAtTime(BGM_TARGET_GAIN, now + 0.25);
        if (typeof document === 'undefined' || !document.hidden) {
          this.startBgmLoop();
        }
      } else {
        this.bgmBus.gain.cancelScheduledValues(now);
        this.bgmBus.gain.setValueAtTime(Math.max(0.0001, this.bgmBus.gain.value), now);
        this.bgmBus.gain.linearRampToValueAtTime(0.0001, now + 0.16);
        this.stopBgmLoop();
      }
    } catch {
      if (!enabled) this.stopBgmLoop();
    }
  }

  public unlock(): void {
    if (!this.ctx || this.ctx.state === 'closed') {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
          this.initAudioGraph(this.ctx);
        }
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        void this.ctx.resume().catch(() => {});
      } catch {
        // Autoplay restriction — will resume on next user gesture
      }
    }
    this.unlocked = true;
    this.bindVisibilityHandler();

    if (this.enabled && this.ctx && this.bgmBus && this.ctx.state !== 'closed') {
      try {
        const now = this.ctx.currentTime;
        this.bgmBus.gain.cancelScheduledValues(now);
        this.bgmBus.gain.setValueAtTime(Math.max(0.0001, this.bgmBus.gain.value), now);
        this.bgmBus.gain.linearRampToValueAtTime(BGM_TARGET_GAIN, now + 0.35);
        if (typeof document === 'undefined' || !document.hidden) {
          this.startBgmLoop();
        }
      } catch {
        // Ignore scheduling errors while suspended
      }
    }
  }

  private initAudioGraph(ctx: AudioContext): void {
    // Dedicated warm low-pass filtered bus for cosy BGM
    const bgmFilter = ctx.createBiquadFilter();
    bgmFilter.type = 'lowpass';
    bgmFilter.frequency.value = 1350;
    bgmFilter.Q.value = 0.7;

    const bgmBus = ctx.createGain();
    bgmBus.gain.value = 0.0001;

    bgmBus.connect(bgmFilter);
    bgmFilter.connect(ctx.destination);

    // Clean warm bus for marimba & chime SFX
    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 1.0;
    sfxBus.connect(ctx.destination);

    this.bgmFilter = bgmFilter;
    this.bgmBus = bgmBus;
    this.sfxBus = sfxBus;
  }

  private bindVisibilityHandler(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx || !this.bgmBus || this.ctx.state === 'closed') {
        if (document.hidden) this.stopBgmLoop();
        return;
      }
      try {
        const now = this.ctx.currentTime;
        if (document.hidden) {
          this.bgmBus.gain.cancelScheduledValues(now);
          this.bgmBus.gain.setValueAtTime(Math.max(0.0001, this.bgmBus.gain.value), now);
          this.bgmBus.gain.linearRampToValueAtTime(0.0001, now + 0.15);
          this.stopBgmLoop();
        } else if (this.enabled && this.unlocked) {
          if (this.ctx.state === 'suspended') {
            void this.ctx.resume().catch(() => {});
          }
          this.bgmBus.gain.cancelScheduledValues(now);
          this.bgmBus.gain.setValueAtTime(0.0001, now);
          this.bgmBus.gain.linearRampToValueAtTime(BGM_TARGET_GAIN, now + 0.35);
          this.startBgmLoop();
        }
      } catch {
        if (document.hidden) this.stopBgmLoop();
      }
    });
  }

  private startBgmLoop(): void {
    if (!this.ctx || !this.bgmBus || this.ctx.state === 'closed' || this.bgmTimer !== null) return;
    this.nextStepTime = this.ctx.currentTime + 0.06;
    this.scheduleBgmWindow();
    this.bgmTimer = window.setInterval(() => {
      this.scheduleBgmWindow();
    }, BGM_TICK_MS);
  }

  private stopBgmLoop(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private scheduleBgmWindow(): void {
    if (!this.ctx || !this.bgmBus || !this.enabled) return;
    if (this.ctx.state === 'closed') {
      this.stopBgmLoop();
      return;
    }
    try {
      const now = this.ctx.currentTime;
      // Prevent catch-up burst if the tab paused or frame stalled
      if (this.nextStepTime < now - 0.5) {
        this.nextStepTime = now + 0.05;
      }
      while (this.nextStepTime < now + BGM_LOOKAHEAD_SEC) {
        this.scheduleBgmStep(this.currentStep, this.nextStepTime);
        this.currentStep = (this.currentStep + 1) % (BGM_PROGRESSION.length * 8);
        this.nextStepTime += BGM_STEP_SEC;
      }
    } catch {
      // Ignore Web Audio scheduling errors under restricted autoplay policies
    }
  }

  private scheduleBgmStep(step: number, time: number): void {
    if (!this.ctx || !this.bgmBus) return;
    const barIndex = Math.floor(step / 8);
    const beatInBar = step % 8;
    const chord = BGM_PROGRESSION[barIndex];
    const barDur = BGM_STEP_SEC * 8;

    // 1. Warm felt pad & soft cello root on downbeat of each bar
    if (beatInBar === 0) {
      this.playBgmBass(chord.bass, time, barDur * 0.96);
      chord.pad.forEach((freq, idx) => {
        this.playBgmPadVoice(freq, time + idx * 0.03, barDur * 0.98, 0.036);
      });
    }

    // 2. Gentle acoustic harp/kalimba arpeggio pluck
    const arpFreq = chord.arp[beatInBar];
    if (arpFreq) {
      const accent = beatInBar === 0 || beatInBar === 4 ? 0.072 : beatInBar % 2 === 0 ? 0.052 : 0.038;
      this.playBgmPluck(arpFreq, time, BGM_STEP_SEC * 2.2, accent);
    }

    // 3. Delicate music-box shimmer accent on beat 5 of alternate bars
    if (beatInBar === 4 && chord.shimmer) {
      this.playBgmPluck(chord.shimmer, time + 0.02, BGM_STEP_SEC * 2.8, 0.03);
    }
  }

  private playBgmBass(freq: number, start: number, duration: number): void {
    if (!this.ctx || !this.bgmBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.11, start + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);

    osc.connect(gain);
    gain.connect(this.bgmBus);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  private playBgmPadVoice(freq: number, start: number, duration: number, peak: number): void {
    if (!this.ctx || !this.bgmBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.45);
    gain.gain.setValueAtTime(peak * 0.85, start + Math.max(0.5, duration - 0.65));
    gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);

    osc.connect(gain);
    gain.connect(this.bgmBus);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  private playBgmPluck(freq: number, start: number, duration: number, peak: number): void {
    if (!this.ctx || !this.bgmBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0006, start + duration);

    osc.connect(gain);
    gain.connect(this.bgmBus);
    osc.start(start);
    osc.stop(start + duration + 0.04);
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx || this.ctx.state === 'closed') this.unlock();
    if (!this.ctx || this.ctx.state === 'closed') return null;
    if (this.ctx.state === 'suspended') {
      try {
        void this.ctx.resume().catch(() => {});
      } catch {
        // Autoplay restriction
      }
    }
    return this.ctx;
  }

  /** Helper: renders one warm wooden rosewood marimba bar strike */
  private triggerMarimbaBar(
    ctx: AudioContext,
    freq: number,
    start: number,
    volume: number,
    decaySec = 0.24,
  ): void {
    const dest = this.sfxBus ?? ctx.destination;

    // Gentle low-pass filter to keep the wooden tone cosy and rounded
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3600, freq * 5.2), start);
    filter.Q.value = 0.6;
    filter.connect(dest);

    // 1. Resonant fundamental sine bar tone
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.003, start + 0.035);

    gain.gain.setValueAtTime(0.0008, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0006, start + decaySec);

    osc.connect(gain);
    gain.connect(filter);
    osc.start(start);
    osc.stop(start + decaySec + 0.03);

    // 2. Classic rosewood marimba 4x (2-octave) tuned wooden overtone
    const overtone = ctx.createOscillator();
    const overGain = ctx.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 3.98, start);

    overGain.gain.setValueAtTime(0.0005, start);
    overGain.gain.linearRampToValueAtTime(volume * 0.24, start + 0.003);
    overGain.gain.exponentialRampToValueAtTime(0.0004, start + 0.048);

    overtone.connect(overGain);
    overGain.connect(filter);
    overtone.start(start);
    overtone.stop(start + 0.06);

    // 3. Soft felt-mallet wooden knock transient
    const mallet = ctx.createOscillator();
    const malletGain = ctx.createGain();
    mallet.type = 'triangle';
    mallet.frequency.setValueAtTime(freq * 2.0, start);
    mallet.frequency.exponentialRampToValueAtTime(freq * 1.4, start + 0.018);

    malletGain.gain.setValueAtTime(0.0005, start);
    malletGain.gain.linearRampToValueAtTime(volume * 0.14, start + 0.002);
    malletGain.gain.exponentialRampToValueAtTime(0.0004, start + 0.022);

    mallet.connect(malletGain);
    malletGain.connect(filter);
    mallet.start(start);
    mallet.stop(start + 0.028);
  }

  /** Soft wooden marimba pop when touching/dragging across consecutive letter tiles */
  public playMarimbaStep(stepIndex: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const safeIdx = Math.max(0, Math.min(stepIndex, MARIMBA_SCALE.length - 1));
    const freq = MARIMBA_SCALE[safeIdx];
    this.triggerMarimbaBar(ctx, freq, now, 0.22, 0.22);
  }

  /** Soft button click */
  public playTap(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(460, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.045);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(this.sfxBus ?? ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /** Warm, pleasant wooden marimba chord & soft chime when a valid word is completed */
  public playWordFound(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Lush Fmaj9 marimba roll (matches the F-major cosy BGM!)
    const notes = [349.23, 440.0, 523.25, 659.25, 783.99];
    const now = ctx.currentTime;
    notes.forEach((freq, i) => {
      const start = now + i * 0.048;
      this.triggerMarimbaBar(ctx, freq, start, i === notes.length - 1 ? 0.2 : 0.16, 0.42);
    });

    // Delicate bell-chime shimmer halo on the top note
    const shimmerStart = now + notes.length * 0.048;
    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(1046.5, shimmerStart); // C6
    chimeGain.gain.setValueAtTime(0.0006, shimmerStart);
    chimeGain.gain.linearRampToValueAtTime(0.09, shimmerStart + 0.015);
    chimeGain.gain.exponentialRampToValueAtTime(0.0005, shimmerStart + 0.52);
    chime.connect(chimeGain);
    chimeGain.connect(this.sfxBus ?? ctx.destination);
    chime.start(shimmerStart);
    chime.stop(shimmerStart + 0.55);
  }

  /** Gentle low wood thud when releasing an invalid word */
  public playMiss(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.09);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(this.sfxBus ?? ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Warm magical sparkle for Hint / Zap Decoys */
  public playSparkle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [880, 1174.66, 1318.51, 1760];
    const now = ctx.currentTime;
    notes.forEach((freq, i) => {
      const start = now + i * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
      osc.connect(gain);
      gain.connect(this.sfxBus ?? ctx.destination);
      osc.start(start);
      osc.stop(start + 0.27);
    });
  }

  /** Joyful cosy victory marimba arpeggio for Level Complete */
  public playLevelComplete(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [349.23, 440.0, 523.25, 659.25, 783.99, 1046.5];
    const now = ctx.currentTime;
    notes.forEach((freq, i) => {
      const start = now + i * 0.072;
      this.triggerMarimbaBar(ctx, freq, start, 0.2, 0.56);
    });
  }

  /** Rising wooden marimba tension ticks while a Mystery Gift box swells before popping */
  public playGiftSuspense(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const steps = [0, 0.22, 0.42, 0.6, 0.75, 0.88, 0.99, 1.09, 1.17];
    steps.forEach((offset, i) => {
      const start = now + offset;
      const freq = 340 + i * 58;
      this.triggerMarimbaBar(ctx, freq, start, 0.11 + i * 0.012, 0.1);
    });
  }

  /** Crisp pop + shimmering celebratory fanfare when a Mystery Gift bursts open */
  public playGiftBurst(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Tactile cork-pop thump
    const popOsc = ctx.createOscillator();
    const popGain = ctx.createGain();
    popOsc.type = 'sine';
    popOsc.frequency.setValueAtTime(220, now);
    popOsc.frequency.exponentialRampToValueAtTime(680, now + 0.06);
    popOsc.frequency.exponentialRampToValueAtTime(140, now + 0.14);
    popGain.gain.setValueAtTime(0.001, now);
    popGain.gain.linearRampToValueAtTime(0.28, now + 0.01);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    popOsc.connect(popGain);
    popGain.connect(this.sfxBus ?? ctx.destination);
    popOsc.start(now);
    popOsc.stop(now + 0.18);

    // Sparkling reward chord cascade
    const notes = [587.33, 739.99, 880, 1174.66, 1479.98, 1760];
    notes.forEach((freq, i) => {
      const start = now + 0.05 + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.17, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.52);
      osc.connect(gain);
      gain.connect(this.sfxBus ?? ctx.destination);
      osc.start(start);
      osc.stop(start + 0.55);
    });
  }
}

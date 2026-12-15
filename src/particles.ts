interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vRot: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  shape: 'star' | 'leaf' | 'dot' | 'confetti' | 'heart';
}

const PASTEL_PARTICLE_COLORS = [
  '#A8E6CF',
  '#FFD3B6',
  '#A8D8EA',
  '#D4A5FF',
  '#FFE082',
  '#F8BBD0',
  '#9CCC65',
];

const MAX_PARTICLES = 260;

export class SparkleFX {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private rafId = 0;
  private lastTime = 0;

  private pushParticle(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D context for particle overlay');
    }
    this.ctx = ctx;
    this.resize();
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public burstAt(x: number, y: number, count = 14, tintColor?: string): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const speed = 35 + Math.random() * 85;
      const shapes: Particle['shape'][] = ['star', 'leaf', 'dot'];
      this.pushParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        size: 5 + Math.random() * 6,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 6,
        alpha: 1,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
        color:
          i % 2 === 0 && tintColor
            ? tintColor
            : PASTEL_PARTICLE_COLORS[i % PASTEL_PARTICLE_COLORS.length],
        shape: shapes[i % shapes.length],
      });
    }
    this.ensureLoop();
  }

  public burstHeartsAndStars(x: number, y: number, count = 10): void {
    const palette = ['#FF8FAB', '#FFD54F', '#F8BBD0', '#FFE082', '#FFB3C6'];
    for (let i = 0; i < count; i++) {
      const spread = ((i / Math.max(1, count - 1)) - 0.5) * Math.PI * 1.1;
      const speed = 36 + Math.random() * 64;
      const isHeart = i % 2 === 0;
      this.pushParticle({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 10,
        vx: Math.sin(spread) * speed,
        vy: -Math.cos(spread) * speed - 22,
        size: isHeart ? 5.5 + Math.random() * 4 : 5 + Math.random() * 4.5,
        rotation: (Math.random() - 0.5) * 0.5,
        vRot: (Math.random() - 0.5) * 2.5,
        alpha: 1,
        life: 0,
        maxLife: 0.7 + Math.random() * 0.4,
        color: palette[i % palette.length],
        shape: isHeart ? 'heart' : 'star',
      });
    }
    this.ensureLoop();
  }

  public celebrateConfetti(): void {
    const w = this.canvas.clientWidth || 380;
    const h = this.canvas.clientHeight || 680;
    for (let i = 0; i < 55; i++) {
      this.pushParticle({
        x: w * 0.15 + Math.random() * w * 0.7,
        y: h * 0.18 + Math.random() * h * 0.14,
        vx: (Math.random() - 0.5) * 200,
        vy: -140 - Math.random() * 140,
        size: 6 + Math.random() * 6,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
        alpha: 1,
        life: 0,
        maxLife: 1.1 + Math.random() * 0.7,
        color: PASTEL_PARTICLE_COLORS[i % PASTEL_PARTICLE_COLORS.length],
        shape: i % 4 === 0 ? 'heart' : i % 3 === 0 ? 'star' : 'confetti',
      });
    }
    this.ensureLoop();
  }

  private clearCanvas(): void {
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
  }

  public clear(): void {
    this.particles = [];
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.lastTime = 0;
    this.clearCanvas();
  }

  public step(dt: number): void {
    const safeDt = Math.max(0, Math.min(0.05, dt));
    this.clearCanvas();
    if (this.particles.length === 0) return;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += safeDt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += (p.shape === 'confetti' ? 320 : p.shape === 'heart' ? 85 : 140) * safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.rotation += p.vRot * safeDt;
      p.alpha = Math.max(0, 1 - p.life / p.maxLife);

      this.drawParticle(p);
    }
  }

  private drawParticle(p: Particle): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    ctx.fillStyle = p.color;

    if (p.shape === 'star') {
      const s = p.size;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2;
        ctx.lineTo(Math.cos(ang) * s, Math.sin(ang) * s);
        ctx.lineTo(Math.cos(ang + Math.PI / 4) * (s * 0.35), Math.sin(ang + Math.PI / 4) * (s * 0.35));
      }
      ctx.closePath();
      ctx.fill();
    } else if (p.shape === 'heart') {
      const s = p.size * 0.72;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.35);
      ctx.bezierCurveTo(-s, -s * 0.45, -s * 0.55, -s * 1.15, 0, -s * 0.45);
      ctx.bezierCurveTo(s * 0.55, -s * 1.15, s, -s * 0.45, 0, s * 0.35);
      ctx.closePath();
      ctx.fill();
    } else if (p.shape === 'leaf') {
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * 0.75, p.size * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.shape === 'confetti') {
      ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private ensureLoop(): void {
    if (this.rafId) return;
    this.lastTime = 0;
    const tick = (now: number) => {
      const dt = this.lastTime > 0 ? Math.max(0, Math.min(0.05, (now - this.lastTime) / 1000)) : 1 / 60;
      this.lastTime = now;
      this.step(dt);
      if (this.particles.length > 0) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = 0;
        this.lastTime = 0;
        this.clearCanvas();
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }
}

interface Firefly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  glowRadius: number;
  life: number;
  maxLife: number;
  fadeIn: number;
  fadeOut: number;
  pulsePhase: number;
  pulseSpeed: number;
  swayPhase: number;
  swaySpeed: number;
  swayAmp: number;
  coreColor: string;
  glowColor: string;
}

const MAX_FIREFLIES = 42;

const FIREFLY_PALETTE = [
  { core: '#FFFDF0', glow: '255, 224, 122' }, // Warm sunlit gold
  { core: '#FFF9D6', glow: '255, 206, 102' }, // Honey amber
  { core: '#FFFBE6', glow: '255, 236, 153' }, // Soft buttercream glow
  { core: '#F7FFE0', glow: '220, 245, 132' }, // Gentle meadow firefly lime-gold
];

/**
 * Renders gentle, warm-glowing fireflies drifting across the scenic puzzle background
 * when a Hint is activated, then fading out smoothly with zero idle CPU usage.
 */
export class FireflyFX {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private fireflies: Firefly[] = [];
  private rafId = 0;
  private lastTime = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D context for firefly canvas');
    }
    this.ctx = ctx;
    this.resize();
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public getActiveCount(): number {
    return this.fireflies.length;
  }

  public spawnHintWave(count = 20): void {
    this.resize();
    const w = this.canvas.clientWidth || 380;
    const h = this.canvas.clientHeight || 720;

    for (let i = 0; i < count; i++) {
      if (this.fireflies.length >= MAX_FIREFLIES) {
        this.fireflies.shift();
      }
      const palette = FIREFLY_PALETTE[i % FIREFLY_PALETTE.length];
      const fromLeft = i % 2 === 0;
      const startX =
        i % 3 === 0
          ? (fromLeft ? w * (0.04 + Math.random() * 0.22) : w * (0.74 + Math.random() * 0.22))
          : w * (0.06 + Math.random() * 0.88);
      const startY = h * (0.08 + Math.random() * 0.84);
      const driftDir = fromLeft ? 1 : -1;
      const maxLife = 4.6 + Math.random() * 2.0;

      this.fireflies.push({
        x: startX,
        y: startY,
        vx: driftDir * (10 + Math.random() * 18),
        vy: -(8 + Math.random() * 14),
        radius: 2.2 + Math.random() * 1.8,
        glowRadius: 11 + Math.random() * 9,
        life: 0,
        maxLife,
        fadeIn: 0.45 + Math.random() * 0.35,
        fadeOut: 1.1 + Math.random() * 0.45,
        pulsePhase: Math.random() * Math.PI * 2,
        pulseSpeed: 2.6 + Math.random() * 2.2,
        swayPhase: Math.random() * Math.PI * 2,
        swaySpeed: 1.2 + Math.random() * 1.1,
        swayAmp: 10 + Math.random() * 14,
        coreColor: palette.core,
        glowColor: palette.glow,
      });
    }
    this.ensureLoop();
  }

  private clearCanvas(): void {
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
  }

  public clear(): void {
    this.fireflies = [];
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.lastTime = 0;
    this.clearCanvas();
  }

  public step(dt: number): void {
    const safeDt = Math.max(0, Math.min(0.05, dt));
    this.clearCanvas();
    if (this.fireflies.length === 0) return;

    const w = this.canvas.clientWidth || 380;
    const h = this.canvas.clientHeight || 720;

    for (let i = this.fireflies.length - 1; i >= 0; i--) {
      const f = this.fireflies[i];
      f.life += safeDt;
      if (f.life >= f.maxLife) {
        this.fireflies.splice(i, 1);
        continue;
      }

      f.pulsePhase += f.pulseSpeed * safeDt;
      f.swayPhase += f.swaySpeed * safeDt;

      const swayX = Math.sin(f.swayPhase) * f.swayAmp * safeDt;
      const swayY = Math.cos(f.swayPhase * 0.8) * (f.swayAmp * 0.55) * safeDt;
      f.x += f.vx * safeDt + swayX;
      f.y += f.vy * safeDt + swayY;

      if (f.x < -f.glowRadius) f.x = w + f.glowRadius;
      else if (f.x > w + f.glowRadius) f.x = -f.glowRadius;
      if (f.y < -f.glowRadius) f.y = h + f.glowRadius;
      else if (f.y > h + f.glowRadius) f.y = -f.glowRadius;

      let env = 1;
      if (f.life < f.fadeIn) {
        env = f.life / f.fadeIn;
      } else if (f.life > f.maxLife - f.fadeOut) {
        env = Math.max(0, (f.maxLife - f.life) / f.fadeOut);
      }

      const pulse = 0.52 + 0.48 * (0.5 + 0.5 * Math.sin(f.pulsePhase));
      const alpha = Math.max(0, Math.min(1, env * pulse));

      this.drawFirefly(f, alpha, pulse);
    }
  }

  private drawFirefly(f: Firefly, alpha: number, pulse: number): void {
    const ctx = this.ctx;
    const glowR = f.glowRadius * (0.85 + 0.25 * pulse);

    ctx.save();
    const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, glowR);
    grad.addColorStop(0, `rgba(${f.glowColor}, ${(0.88 * alpha).toFixed(3)})`);
    grad.addColorStop(0.38, `rgba(${f.glowColor}, ${(0.42 * alpha).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${f.glowColor}, 0)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(f.x, f.y, glowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = Math.min(1, alpha * 1.08);
    ctx.fillStyle = f.coreColor;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.radius * (0.9 + 0.18 * pulse), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private ensureLoop(): void {
    if (this.rafId) return;
    this.lastTime = 0;
    const tick = (now: number) => {
      const dt =
        this.lastTime > 0 ? Math.max(0, Math.min(0.05, (now - this.lastTime) / 1000)) : 1 / 60;
      this.lastTime = now;
      this.step(dt);
      if (this.fireflies.length > 0) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = 0;
        this.lastTime = 0;
        this.clearCanvas();
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }
}

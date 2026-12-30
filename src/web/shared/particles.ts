// Canvas 2D particle effects for the TV view (S10).
//
// One canvas is created lazily on the first effect, over the TV view only, and never
// when `prefers-reduced-motion: reduce` matches. Live particles are capped and finished
// ones are removed every frame. The pure helpers (`spawnParticles`, `stepParticles`,
// `prefersReducedMotion`) hold no canvas state, so the unit tests drive them without a
// browser.

/** The hard cap on live particles; a burst never pushes the field past it. */
export const MAX_PARTICLES = 200;

export type ParticleShape = 'confetti' | 'strip' | 'spark' | 'shape';

export interface Particle {
  shape: ParticleShape;
  /** Viewport pixels. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  color: string;
  alpha: number;
  rotation: number;
  spin: number;
  /** Seconds left; the particle is removed once it reaches zero. */
  life: number;
  maxLife: number;
}

export interface SpawnOptions {
  shape: ParticleShape;
  count: number;
  /** Origin in viewport pixels. */
  x: number;
  y: number;
  /** Half-size of the spawn box around the origin. */
  spread?: number;
  colors: readonly string[];
  alpha?: number;
  /** Explicit gate; defaults to the `prefers-reduced-motion` query. */
  reducedMotion?: boolean;
  /** Injectable for tests. */
  random?: () => number;
}

interface ShapeSpec {
  gravity: number;
  minSpeed: number;
  maxSpeed: number;
  minSize: number;
  maxSize: number;
  minLife: number;
  maxLife: number;
  /** Width of the fan around the heading, in radians; 2π is a full circle. */
  fan: number;
  /** Centre of the fan, in radians. */
  heading: number;
  drag: number;
}

const SHAPE_SPECS: Record<ParticleShape, ShapeSpec> = {
  // Confetti flies up in a fan and falls back under gravity.
  confetti: {
    gravity: 620,
    minSpeed: 180,
    maxSpeed: 430,
    minSize: 9,
    maxSize: 18,
    minLife: 1.1,
    maxLife: 1.9,
    fan: Math.PI * 0.6,
    heading: -Math.PI / 2,
    drag: 0.6,
  },
  // Strips drop from above the top edge and drift down.
  strip: {
    gravity: 150,
    minSpeed: 30,
    maxSpeed: 130,
    minSize: 10,
    maxSize: 22,
    minLife: 2.4,
    maxLife: 3.6,
    fan: Math.PI,
    heading: Math.PI / 2,
    drag: 0.4,
  },
  // Sparks pop out of the timer ring and drift up slowly.
  spark: {
    gravity: -40,
    minSpeed: 90,
    maxSpeed: 240,
    minSize: 3,
    maxSize: 7,
    minLife: 0.4,
    maxLife: 0.8,
    fan: Math.PI * 2,
    heading: 0,
    drag: 0.8,
  },
  // Soft shapes float up slowly behind the lobby.
  shape: {
    gravity: 0,
    minSpeed: 12,
    maxSpeed: 38,
    minSize: 44,
    maxSize: 110,
    minLife: 4,
    maxLife: 7,
    fan: Math.PI * 0.5,
    heading: -Math.PI / 2,
    drag: 0,
  },
};

/** True when the user asked for reduced motion; false without a browser query. */
export function prefersReducedMotion(): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Adds particles to `live`, honouring the cap and the reduced-motion gate. Returns how
 * many were added: zero under reduced motion or when the field is already full.
 */
export function spawnParticles(live: Particle[], options: SpawnOptions): number {
  const reduced = options.reducedMotion ?? prefersReducedMotion();
  if (reduced) return 0;
  const room = MAX_PARTICLES - live.length;
  if (room <= 0) return 0;
  const requested = Math.floor(options.count);
  if (requested <= 0) return 0;
  const count = Math.min(requested, room);
  const random = options.random ?? Math.random;
  const spec = SHAPE_SPECS[options.shape];
  const spread = options.spread ?? 0;
  const alpha = options.alpha ?? 1;
  const colors = options.colors.length > 0 ? options.colors : ['#f5f7fa'];

  for (let index = 0; index < count; index += 1) {
    const angle = spec.heading + (random() - 0.5) * spec.fan;
    const speed = spec.minSpeed + random() * (spec.maxSpeed - spec.minSpeed);
    const maxLife = spec.minLife + random() * (spec.maxLife - spec.minLife);
    live.push({
      shape: options.shape,
      x: options.x + (random() - 0.5) * 2 * spread,
      y: options.y + (random() - 0.5) * 2 * spread,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      gravity: spec.gravity,
      drag: spec.drag,
      size: spec.minSize + random() * (spec.maxSize - spec.minSize),
      color: colors[Math.floor(random() * colors.length) % colors.length],
      alpha,
      rotation: random() * Math.PI * 2,
      spin: (random() - 0.5) * 6,
      life: maxLife,
      maxLife,
    });
  }
  return count;
}

/** Moves every particle one step and removes the ones whose life ran out. */
export function stepParticles(live: Particle[], dtSeconds: number): void {
  // A long frame (a background tab) must not teleport every particle off screen.
  const dt = Math.min(Math.max(dtSeconds, 0), 0.05);
  if (dt === 0) return;
  for (let index = live.length - 1; index >= 0; index -= 1) {
    const particle = live[index];
    particle.life -= dt;
    if (particle.life <= 0) {
      live.splice(index, 1);
      continue;
    }
    particle.vy += particle.gravity * dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    const damping = 1 - particle.drag * dt;
    particle.vx *= damping;
    particle.vy *= damping;
    particle.rotation += particle.spin * dt;
  }
}

/** The one-shot effects the TV can fire. */
export type BurstEffect = 'confetti' | 'podium' | 'sparks';

export interface ParticleLayer {
  /** One-shot burst; nothing happens under `prefers-reduced-motion: reduce`. */
  burst(effect: BurstEffect, origin?: { x: number; y: number }): void;
  /** Slow floating soft shapes; the lobby calls this when it appears. */
  startAmbient(): void;
  /** Clears every particle, stops the ambient shapes and empties the canvas. */
  clear(): void;
}

const CONFETTI_COLORS = ['#6c4ce0', '#35c6e8', '#ffc145', '#2fbf71', '#f5f7fa'] as const;
const SPARK_COLORS = ['#ffc145', '#e4572e', '#f5f7fa'] as const;
const SHAPE_COLORS = [
  'rgba(108, 76, 224, 0.18)',
  'rgba(53, 198, 232, 0.14)',
  'rgba(255, 193, 69, 0.12)',
] as const;
const AMBIENT_GAP_MS = 700;

/**
 * The TV's particle field. The canvas is appended to `host` on the first effect, sits
 * above the content with `pointer-events: none` and `aria-hidden`, and is cleared when
 * the screen changes or the page is hidden.
 */
export function createParticleLayer(host: HTMLElement): ParticleLayer {
  const live: Particle[] = [];
  let canvas: HTMLCanvasElement | null = null;
  let context: CanvasRenderingContext2D | null = null;
  let frame = 0;
  let lastTime = 0;
  let viewWidth = 0;
  let viewHeight = 0;
  let pixelRatio = 1;
  let ambient = false;
  let ambientTimer = 0;

  function resize(): void {
    if (canvas === null) return;
    viewWidth = Math.max(1, window.innerWidth);
    viewHeight = Math.max(1, window.innerHeight);
    pixelRatio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(viewWidth * pixelRatio);
    canvas.height = Math.round(viewHeight * pixelRatio);
  }

  /** Creates the canvas on the first effect only. */
  function ensureContext(): CanvasRenderingContext2D | null {
    if (context !== null) return context;
    try {
      const element = document.createElement('canvas');
      element.className = 'particle-canvas';
      element.setAttribute('aria-hidden', 'true');
      element.style.pointerEvents = 'none';
      host.append(element);
      const created = element.getContext('2d');
      if (created === null) {
        element.remove();
        return null;
      }
      canvas = element;
      context = created;
      resize();
    } catch {
      context = null;
      canvas = null;
    }
    return context;
  }

  function draw(): void {
    if (context === null || canvas === null) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, viewWidth, viewHeight);
    for (const particle of live) {
      // Fade out over the last third of the particle's life.
      const fade = Math.min(1, particle.life / Math.max(0.001, particle.maxLife * 0.35));
      context.globalAlpha = particle.alpha * fade;
      context.fillStyle = particle.color;
      if (particle.shape === 'spark' || particle.shape === 'shape') {
        context.beginPath();
        context.arc(particle.x, particle.y, particle.size / 2, 0, Math.PI * 2);
        context.fill();
        continue;
      }
      const height = particle.shape === 'strip' ? particle.size * 2.4 : particle.size * 0.65;
      context.save();
      context.translate(particle.x, particle.y);
      context.rotate(particle.rotation);
      context.fillRect(-particle.size / 2, -height / 2, particle.size, height);
      context.restore();
    }
    context.globalAlpha = 1;
  }

  function paint(now: number): void {
    frame = 0;
    if (context === null) {
      live.length = 0;
      return;
    }
    const dt = lastTime === 0 ? 0 : (now - lastTime) / 1000;
    lastTime = now;
    stepParticles(live, dt);
    draw();
    if (live.length > 0) {
      frame = window.requestAnimationFrame(paint);
    } else {
      lastTime = 0;
    }
  }

  function schedule(): void {
    if (frame !== 0) return;
    lastTime = 0;
    frame = window.requestAnimationFrame(paint);
  }

  function stopLive(): void {
    live.length = 0;
    if (frame !== 0) window.cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
    if (context !== null) {
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, viewWidth, viewHeight);
    }
  }

  function spawnAmbientShapes(): void {
    if (prefersReducedMotion() || ensureContext() === null) return;
    spawnParticles(live, {
      shape: 'shape',
      count: 2,
      x: viewWidth * (0.1 + Math.random() * 0.8),
      y: viewHeight * (0.55 + Math.random() * 0.4),
      spread: 40,
      colors: SHAPE_COLORS,
      reducedMotion: false,
    });
    schedule();
  }

  function stopAmbientTimer(): void {
    if (ambientTimer !== 0) window.clearInterval(ambientTimer);
    ambientTimer = 0;
  }

  function burst(effect: BurstEffect, origin?: { x: number; y: number }): void {
    if (prefersReducedMotion() || ensureContext() === null) return;
    const centerX = origin?.x ?? viewWidth / 2;
    const centerY = origin?.y ?? viewHeight / 2;
    if (effect === 'confetti') {
      spawnParticles(live, {
        shape: 'confetti',
        count: 90,
        x: centerX,
        y: centerY,
        spread: 60,
        colors: CONFETTI_COLORS,
        reducedMotion: false,
      });
    } else if (effect === 'podium') {
      spawnParticles(live, {
        shape: 'confetti',
        count: 110,
        x: centerX,
        y: centerY,
        spread: 90,
        colors: CONFETTI_COLORS,
        reducedMotion: false,
      });
      // Long strips fall from above the top edge across the full width.
      spawnParticles(live, {
        shape: 'strip',
        count: 50,
        x: viewWidth / 2,
        y: -20,
        spread: viewWidth / 2,
        colors: CONFETTI_COLORS,
        reducedMotion: false,
      });
    } else {
      spawnParticles(live, {
        shape: 'spark',
        count: 16,
        x: centerX,
        y: centerY,
        spread: 26,
        colors: SPARK_COLORS,
        reducedMotion: false,
      });
    }
    schedule();
  }

  function startAmbient(): void {
    if (prefersReducedMotion() || ensureContext() === null) return;
    ambient = true;
    if (ambientTimer !== 0) return;
    ambientTimer = window.setInterval(spawnAmbientShapes, AMBIENT_GAP_MS);
    spawnAmbientShapes();
  }

  function clear(): void {
    ambient = false;
    stopAmbientTimer();
    stopLive();
  }

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopAmbientTimer();
      stopLive();
      return;
    }
    // Back from a hidden tab: the lobby shapes resume when the lobby asked for them.
    if (ambient) startAmbient();
  });

  return { burst, startAmbient, clear };
}

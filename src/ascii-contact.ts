type Rgb = readonly [number, number, number];

const CHARS = '  .,:;~-=+*#%@';
const LUT_SIZE = 48;
const FRAME_INTERVAL_MS = 85;
const MAX_COLS = 160;
const MAX_ROWS = 48;

const PALETTE: readonly Rgb[] = [
  [0x28, 0x2c, 0x26], // deep edge against #12130f
  [0x8c, 0x9b, 0x9a], // --wave-slate
  [0xb7, 0xc9, 0x8d], // --wave-sage
  [0xdc, 0xae, 0x6a], // --wave-amber
  [0xd2, 0x80, 0x54], // --wave-copper
  [0xb5, 0x43, 0x1d], // --wave-rust
];

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function toHex(channel: number): string {
  return Math.round(clamp(channel, 0, 255))
    .toString(16)
    .padStart(2, '0');
}

function buildPaletteLut(size: number): string[] {
  const lut: string[] = [];
  const last = PALETTE.length - 1;

  for (let i = 0; i < size; i += 1) {
    const pos = (i / (size - 1)) * last;
    const idx = Math.min(Math.floor(pos), last - 1);
    const local = pos - idx;
    const t = 0.5 - 0.5 * Math.cos(Math.PI * local);
    const a = PALETTE[idx];
    const b = PALETTE[idx + 1];
    lut.push(
      `#${toHex(a[0] + (b[0] - a[0]) * t)}${toHex(a[1] + (b[1] - a[1]) * t)}${toHex(
        a[2] + (b[2] - a[2]) * t
      )}`
    );
  }

  return lut;
}

const COLOR_LUT = buildPaletteLut(LUT_SIZE);

interface GridMetrics {
  cols: number;
  rows: number;
  compact: boolean;
}

function measureGrid(container: HTMLElement): GridMetrics {
  const rect = container.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;

  const probe = document.createElement('span');
  probe.textContent = 'MMMMMMMMMM';
  probe.style.position = 'absolute';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  probe.style.whiteSpace = 'pre';
  container.appendChild(probe);

  const probeRect = probe.getBoundingClientRect();
  container.removeChild(probe);

  const computed = window.getComputedStyle(container);
  const parsedLineHeight = parseFloat(computed.lineHeight);
  const parsedFontSize = parseFloat(computed.fontSize) || 12;

  const charWidth = probeRect.width > 0 ? probeRect.width / 10 : parsedFontSize * 0.62;
  const lineHeight =
    Number.isFinite(parsedLineHeight) && parsedLineHeight > 0
      ? parsedLineHeight
      : parsedFontSize * 1.18;

  return {
    cols: clamp(Math.ceil(width / charWidth) + 1, 20, MAX_COLS),
    rows: clamp(Math.ceil(height / lineHeight) + 1, 10, MAX_ROWS),
    compact: width <= 720,
  };
}

function renderSignalFrame(cols: number, rows: number, compact: boolean, time: number): string {
  const maxCharIdx = CHARS.length - 1;
  const maxColorIdx = LUT_SIZE - 1;
  // Center the gentle beacon slightly right-of-center so it balances the left-aligned contact copy
  const cx = compact ? 0.68 : 0.74;
  const cy = compact ? 0.62 : 0.52;
  const aspect = compact ? 1.5 : 2.15;
  const output: string[] = new Array(rows);

  for (let y = 0; y < rows; y += 1) {
    const v = rows > 1 ? y / (rows - 1) : 0;
    const rowParts: string[] = [];

    let runColor = -1;
    let runChars = '';

    const flush = () => {
      if (!runChars) return;
      if (runColor < 0) {
        rowParts.push(runChars);
      } else {
        rowParts.push(`<span style="color:${COLOR_LUT[runColor]}">${runChars}</span>`);
      }
      runChars = '';
    };

    for (let x = 0; x < cols; x += 1) {
      const u = cols > 1 ? x / (cols - 1) : 0;
      const dx = (u - cx) * aspect;
      const dy = v - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const angle = Math.atan2(dy, dx);

      // Slow concentric signal rings with a subtle organic wobble
      const wobble = 0.04 * Math.sin(angle * 3 + time * 0.6);
      const ring = 0.5 + 0.5 * Math.cos((dist + wobble) * 14.5 - time * 1.15);
      const crest = Math.pow(ring, 2.35);

      // Core warm glow + radial falloff
      const core = Math.exp(-dist * dist * 16.0);
      const fade = Math.exp(-dist * (compact ? 2.15 : 1.75));
      // Soft left-side mask so copy stays effortlessly crisp
      const leftMask = smoothstep(compact ? 0.12 : 0.28, compact ? 0.62 : 0.68, u);

      const intensity = clamp((crest * fade * 0.88 + core * 0.62) * leftMask, 0, 1);
      const charIdx = Math.round(intensity * maxCharIdx);
      const ch = CHARS[charIdx];

      if (ch === ' ') {
        if (runColor !== -1) {
          flush();
          runColor = -1;
        }
        runChars += ' ';
        continue;
      }

      const colorCoord = clamp(
        0.18 + intensity * 0.58 + core * 0.26 + 0.1 * Math.sin(time * 0.4 + dist * 2.5),
        0,
        1
      );
      const colorIdx = clamp(Math.round(colorCoord * maxColorIdx), 0, maxColorIdx);

      if (colorIdx !== runColor) {
        flush();
        runColor = colorIdx;
      }
      runChars += ch;
    }

    flush();
    output[y] = rowParts.join('');
  }

  return output.join('\n');
}

export function initAsciiContact(
  container: HTMLElement,
  section: HTMLElement,
  reduceMotion: MediaQueryList
): () => void {
  let grid: GridMetrics = measureGrid(container);
  let rafId = 0;
  let lastFrameTime = 0;
  let phase = 0;
  let isVisible = false;
  let isPageVisible = !document.hidden;
  let resizeTimer = 0;

  const paint = () => {
    container.innerHTML = renderSignalFrame(grid.cols, grid.rows, grid.compact, phase);
  };

  const stop = () => {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const tick = (now: number) => {
    rafId = 0;
    if (reduceMotion.matches || !isVisible || !isPageVisible) return;

    if (now - lastFrameTime >= FRAME_INTERVAL_MS) {
      const dt = lastFrameTime === 0 ? FRAME_INTERVAL_MS : Math.min(now - lastFrameTime, 250);
      lastFrameTime = now;
      phase += dt * 0.001;
      paint();
    }

    rafId = window.requestAnimationFrame(tick);
  };

  const start = () => {
    if (reduceMotion.matches || !isVisible || !isPageVisible || rafId) return;
    lastFrameTime = 0;
    rafId = window.requestAnimationFrame(tick);
  };

  paint();

  const onVisibilityChange = () => {
    isPageVisible = !document.hidden;
    if (isPageVisible) start();
    else stop();
  };

  const onMotionChange = () => {
    if (reduceMotion.matches) {
      stop();
      paint();
    } else {
      start();
    }
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  reduceMotion.addEventListener('change', onMotionChange);

  let intersectionObserver: IntersectionObserver | undefined;
  if ('IntersectionObserver' in window) {
    intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
        if (isVisible) start();
        else stop();
      },
      { threshold: 0 }
    );
    intersectionObserver.observe(section);
  } else {
    isVisible = true;
    start();
  }

  let resizeObserver: ResizeObserver | undefined;
  const scheduleMeasure = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const next = measureGrid(container);
      if (next.cols === grid.cols && next.rows === grid.rows && next.compact === grid.compact) {
        return;
      }
      grid = next;
      paint();
    }, 100);
  };

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(scheduleMeasure);
    resizeObserver.observe(section);
  } else {
    window.addEventListener('resize', scheduleMeasure, { passive: true });
  }

  document.fonts?.ready.then(() => {
    const next = measureGrid(container);
    if (next.cols !== grid.cols || next.rows !== grid.rows || next.compact !== grid.compact) {
      grid = next;
      paint();
    }
  });

  return () => {
    stop();
    window.clearTimeout(resizeTimer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    reduceMotion.removeEventListener('change', onMotionChange);
    intersectionObserver?.disconnect();
    resizeObserver?.disconnect();
    window.removeEventListener('resize', scheduleMeasure);
  };
}

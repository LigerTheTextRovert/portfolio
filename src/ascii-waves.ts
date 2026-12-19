type Rgb = readonly [number, number, number];

const CHARS = '  .,:;+=*#%@';
const LUT_SIZE = 72;
const FRAME_INTERVAL_MS = 72;
const MAX_COLS = 420;
const MAX_ROWS = 120;

const PALETTE: readonly Rgb[] = [
  [0x28, 0x2c, 0x26], // muted deep edge against #12130f
  [0x8c, 0x9b, 0x9a], // --wave-slate
  [0xb7, 0xc9, 0x8d], // --wave-sage
  [0xd6, 0xd0, 0xc2], // --wave-neutral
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
    // Cosine easing keeps color transitions smooth without abrupt slope changes
    const t = 0.5 - 0.5 * Math.cos(Math.PI * local);
    const a = PALETTE[idx];
    const b = PALETTE[idx + 1];
    const r = a[0] + (b[0] - a[0]) * t;
    const g = a[1] + (b[1] - a[1]) * t;
    const bl = a[2] + (b[2] - a[2]) * t;
    lut.push(`#${toHex(r)}${toHex(g)}${toHex(bl)}`);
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
  const parsedFontSize = parseFloat(computed.fontSize) || 13;

  const charWidth = probeRect.width > 0 ? probeRect.width / 10 : parsedFontSize * 0.62;
  const lineHeight =
    Number.isFinite(parsedLineHeight) && parsedLineHeight > 0
      ? parsedLineHeight
      : parsedFontSize * 1.18;

  const cols = clamp(Math.ceil(width / charWidth) + 2, 24, MAX_COLS);
  const rows = clamp(Math.ceil(height / lineHeight) + 2, 14, MAX_ROWS);

  return {
    cols,
    rows,
    compact: width <= 820,
  };
}

function renderFrame(cols: number, rows: number, compact: boolean, time: number): string {
  const maxCharIdx = CHARS.length - 1;
  const maxColorIdx = LUT_SIZE - 1;
  const aspect = compact ? 1.15 : 1.75;
  const output: string[] = new Array(rows);

  for (let y = 0; y < rows; y += 1) {
    const v = rows > 1 ? y / (rows - 1) : 0;
    const ny = (v - 0.5) * 2.2;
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
      const nx = (u - 0.5) * 2.2 * aspect;

      // Multi-frequency interference with non-commensurate speeds avoids obvious looping
      const w1 = Math.sin(
        nx * 1.85 + ny * 0.85 - time * 0.38 + Math.sin(ny * 2.15 + time * 0.21) * 0.85
      );
      const w2 = Math.sin(
        nx * 1.27 - ny * 2.04 + time * 0.29 + Math.cos(nx * 1.53 - time * 0.17) * 0.72
      );
      const w3 = Math.cos((nx * 0.78 + ny * 1.52) * 1.72 - time * 0.23);
      const flow = w1 * 0.48 + w2 * 0.34 + w3 * 0.18;

      const waveBand = Math.sin(flow * 3.15 + ny * 2.55 - nx * 0.62 + time * 0.12);
      const ridge = Math.pow(0.5 + 0.5 * waveBand, compact ? 1.95 : 1.75);

      const envelope = compact
        ? 0.48 + 0.52 * smoothstep(0.05, 0.95, v * 0.85 + u * 0.25)
        : 0.28 + 0.72 * smoothstep(0.04, 0.9, u * 0.88 + v * 0.26);

      const intensity = clamp(ridge * envelope, 0, 1);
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

      // Spatially continuous color coordinate following the wave's flow and crests
      const drift =
        0.5 +
        0.34 * Math.sin(nx * 0.72 - ny * 0.68 + time * 0.14 + flow * 0.7) +
        0.24 * (intensity - 0.38) +
        0.16 * (u - 0.45);
      const colorIdx = clamp(Math.round(drift * maxColorIdx), 0, maxColorIdx);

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

export function initAsciiWaves(
  container: HTMLElement,
  hero: HTMLElement,
  reduceMotion: MediaQueryList
): () => void {
  let grid: GridMetrics = measureGrid(container);
  let rafId = 0;
  let lastFrameTime = 0;
  let phase = 0;
  let isVisible = true;
  let isPageVisible = !document.hidden;
  let resizeTimer = 0;

  const paint = () => {
    container.innerHTML = renderFrame(grid.cols, grid.rows, grid.compact, phase);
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

  // Paint immediately so there is no blank frame or layout shift
  paint();
  start();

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
    intersectionObserver.observe(hero);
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
    resizeObserver.observe(hero);
  } else {
    window.addEventListener('resize', scheduleMeasure, { passive: true });
  }

  // Re-measure cleanly once webfont finishes loading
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

const PALETTE = [[18, 48, 110], [47, 111, 214], [124, 196, 255], [29, 78, 216]];
const CHARACTERS = ' =+xX0S8#@';
const CELL_WIDTH = 10.8;
const CELL_HEIGHT = 18;
const INTRO_SECONDS = 2.4;
const PIXEL_BUDGET = 960 * 540;
const FRAME_INTERVAL = 1000 / 15;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const fract = (n: number) => n - Math.floor(n);
const square = (n: number) => n * n;
const smooth = (n: number) => n * n * (3 - 2 * n);
const smoothstep = (start: number, end: number, value: number) => smooth(clamp((value - start) / (end - start)));

function hash(x: number, y: number) {
    const a = fract(x * 0.1031);
    const b = fract(y * 0.1031);
    const d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33);
    return fract((a + b + 2 * d) * (a + d));
}

function gradient(x: number, y: number, dx: number, dy: number) {
    const a = fract(x * 0.1031);
    const b = fract(y * 0.103);
    const c = fract(x * 0.0973);
    const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
    return (2 * fract((a + b + 2 * d) * (c + d)) - 1) * dx +
        (2 * fract((a + c + 2 * d) * (b + d)) - 1) * dy;
}

function noise(x: number, y: number) {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const u = fx ** 3 * (fx * (6 * fx - 15) + 10);
    const v = fy ** 3 * (fy * (6 * fy - 15) + 10);
    return 0.5 + 0.5 * mix(
        mix(gradient(i, j, fx, fy), gradient(i + 1, j, fx - 1, fy), u),
        mix(gradient(i, j + 1, fx, fy - 1), gradient(i + 1, j + 1, fx - 1, fy - 1), u), v,
    );
}

function buildColorTables() {
    const colors = PALETTE.map(color => {
        const [r, g, b] = color.map(channel => {
            const value = channel / 255;
            return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
        const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
        const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
        return [
            0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
        ];
    });
    const tones = Array.from({ length: 256 }, (_, i) => {
        const value = i / 255;
        const index = smoothstep(0.3, 1, value) * (colors.length - 1);
        const first = colors[Math.floor(index)];
        const second = colors[Math.min(Math.ceil(index), colors.length - 1)];
        return [...first.map((channel, j) => mix(channel, second[j], fract(index))), smoothstep(0, 0.38, value)];
    });
    const srgb = Uint8Array.from({ length: 1024 }, (_, i) => {
        const value = i / 1023;
        return Math.round(255 * (value < 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055));
    });
    return { tones, srgb };
}

const BACKGROUND = 13;
const TILE = 64;

interface Cell {
    x: number;
    y: number;
    sample: number;
    pick: number;
    level: number;
    salt: number;
}

function makeGlyphMasks(ratio: number) {
    const width = Math.max(2, Math.floor(CELL_WIDTH * ratio));
    const height = Math.max(2, Math.floor(CELL_HEIGHT * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = CHARACTERS.length * width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return { width, height, masks: new Uint8ClampedArray() };
    context.font = '300 ' + (14 * ratio) + 'px ui-monospace, Menlo, Consolas, monospace';
    context.textBaseline = 'middle';
    context.textAlign = 'center';
    for (let i = 1; i < CHARACTERS.length; i++) {
        context.fillText(CHARACTERS[i], (i + 0.5) * width, height * 0.53);
    }
    return { width, height, masks: context.getImageData(0, 0, canvas.width, height).data };
}

function pack(r: number, g: number, b: number) {
    return 0xff000000 | (Math.min(255, Math.max(0, b)) << 16) |
        (Math.min(255, Math.max(0, g)) << 8) | Math.min(255, Math.max(0, r));
}

const MOBILE_MAX_WIDTH = 639;
const DESKTOP_CENTER_ALPHA = 0.2;
const MOBILE_CENTER_ALPHA = 0.68;

export function animateAsciiBackground(canvas: HTMLCanvasElement, reveal = 0) {
    // Rasterize a small image on the CPU and submit it once. This path also
    // runs when the browser has no accelerated graphics context.
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const { tones, srgb } = buildColorTables();
    const grain = Int8Array.from({ length: TILE * TILE }, () => (Math.random() + Math.random() - 1) * 10);
    let width = 0;
    let height = 0;
    let field: ImageData;
    let output: ImageData;
    let pixels: Uint32Array;
    let coverage: Float32Array;
    let brightness: Float32Array;
    let cells: Cell[] = [];
    let horizontal: { column: number; weight: number }[] = [];
    let vertical: { row: number; weight: number }[] = [];
    let opacity: Float32Array;
    let row: Float32Array;
    let atlas: ReturnType<typeof makeGlyphMasks>;
    let animationId = 0;
    let last = 0;
    let elapsed = (reducedMotion.matches ? 1 : clamp(reveal)) * INTRO_SECONDS;

    function updateOpacity() {
        if (!width || !canvas.width) return;
        const centerAlpha = width <= MOBILE_MAX_WIDTH ? MOBILE_CENTER_ALPHA : DESKTOP_CENTER_ALPHA;
        opacity = Float32Array.from({ length: canvas.width }, (_, x) => {
            const distance = Math.abs((x + 0.5) / canvas.width - 0.5) * width;
            return 0.6 * mix(centerAlpha, 1, clamp((distance - 340) / 220));
        });
    }

    function updateField(time: number, intro: number) {
        const aspect = width / height;
        const span = 0.5 * Math.max(aspect, 1);
        const arch = -0.17 + 0.02 * Math.sin(time * 0.6);
        const sun = 0.08 * Math.sin(time * 0.31) * span;
        const pixels = field.data;
        let i = 0;
        for (let y = 0; y < field.height; y++) {
            const py = 0.5 - (y + 0.5) / field.height;
            for (let x = 0; x < field.width; x++, i += 4) {
                const px = ((x + 0.5) / field.width - 0.5) * aspect;
                const qx = px + 0.09 * (noise(px * 1.6, py * 1.6 + time * 0.3) - 0.5);
                const qy = py + 0.09 * (noise(px * 1.6 + 4.3, py * 1.6 - time * 0.24) - 0.5);
                const edge = qy - arch + 0.2 * square(qx / span);
                const reveal = smooth(clamp((intro * 1.45 - clamp(edge * 1.3)) / 0.45));
                const toneReveal = mix(0.7, 1, reveal);
                const rim = 0.38 * smoothstep(-0.135, 0.42, edge);
                const spread = Math.sqrt(square((qx - sun) / (0.95 * span)) + square((qy - 0.58) / 0.75));
                const sky = mix(0.55, 1, smoothstep(0.2, 0.95, spread));
                const blend = smoothstep(0.18, 0.62, edge);
                const a = tones[Math.round(rim * toneReveal * 255)];
                const b = tones[Math.round(sky * toneReveal * 255)];
                const lightness = mix(a[0], b[0], blend);
                const greenRed = mix(a[1], b[1], blend);
                const blueYellow = mix(a[2], b[2], blend);
                const l = (lightness + 0.3963377774 * greenRed + 0.2158037573 * blueYellow) ** 3;
                const m = (lightness - 0.1055613458 * greenRed - 0.0638541728 * blueYellow) ** 3;
                const s = (lightness - 0.0894841775 * greenRed - 1.2914855480 * blueYellow) ** 3;
                const r = srgb[Math.round(1023 * clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s))];
                const g = srgb[Math.round(1023 * clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s))];
                const blue = srgb[Math.round(1023 * clamp(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s))];
                const alpha = mix(a[3], b[3], blend) * reveal;
                const value = (0.2126 * r + 0.7152 * g + 0.0722 * blue) / 255 * alpha;
                pixels[i] = r;
                pixels[i + 1] = g;
                pixels[i + 2] = blue;
                pixels[i + 3] = alpha * 255;
                coverage[i / 4] = reveal;
                brightness[i / 4] = value ** 0.75;
            }
        }
    }

    function drawBase(phase: number) {
        const samples = field.data;
        const pitch = field.width * 4;
        const bufferWidth = output.width;
        const grainX = phase * 17;
        const grainY = phase * 59;
        for (let y = 0; y < output.height; y++) {
            const { row: sampleY, weight: yMix } = vertical[y];
            const top = sampleY * pitch;
            for (let j = 0; j < pitch; j += 4) {
                const a = top + j;
                const b = a + pitch;
                const alphaA = samples[a + 3] * (0.9 / 255);
                const alphaB = samples[b + 3] * (0.9 / 255);
                row[j] = mix((samples[a] - BACKGROUND) * alphaA, (samples[b] - BACKGROUND) * alphaB, yMix);
                row[j + 1] = mix((samples[a + 1] - BACKGROUND) * alphaA, (samples[b + 1] - BACKGROUND) * alphaB, yMix);
                row[j + 2] = mix((samples[a + 2] - BACKGROUND) * alphaA, (samples[b + 2] - BACKGROUND) * alphaB, yMix);
                row[j + 3] = mix(alphaA, alphaB, yMix);
            }
            const grainRow = ((y + grainY) & (TILE - 1)) * TILE;
            for (let x = 0; x < bufferWidth; x++) {
                const { column, weight } = horizontal[x];
                const a = column * 4;
                const noise = grain[grainRow + ((x + grainX) & (TILE - 1))] * mix(row[a + 3], row[a + 7], weight);
                const alpha = opacity[x];
                const base = BACKGROUND + noise * alpha;
                pixels[y * bufferWidth + x] = pack(
                    base + mix(row[a], row[a + 4], weight) * alpha,
                    base + mix(row[a + 1], row[a + 5], weight) * alpha,
                    base + mix(row[a + 2], row[a + 6], weight) * alpha,
                );
            }
        }
    }

    function drawGlyphs(glyphTime: number) {
        const flicker = reducedMotion.matches ? 0 : 0.08;
        const decodeFrame = Math.floor(glyphTime * 20);
        const { width: spriteWidth, height: spriteHeight, masks } = atlas;
        const stride = spriteWidth * CHARACTERS.length;
        for (const { x, y, sample, pick, level, salt } of cells) {
            const fieldIndex = sample * 4;
            const value = brightness[sample];
            if (value < 0.07) continue;
            const tick = Math.floor(glyphTime * 9 + level * 9);
            const tone = clamp(value + (hash(salt, tick) - 0.5) * flicker + (level - 0.5) * 0.1);
            if (pick > 0.8 * mix(1, 0.3 + tone * 1.1, 0.55)) continue;
            const decode = 1 - coverage[sample];
            const index = decode > 0.02 && hash(salt * 3.7, decodeFrame) < decode * 1.25
                ? 1 + Math.floor(hash(salt, decodeFrame * 1.37) * (CHARACTERS.length - 1))
                : Math.round(tone * (CHARACTERS.length - 1));
            if (index === 0) continue;
            const alpha = (0.85 / 255 ** 2) * field.data[fieldIndex + 3] * smoothstep(0.07, 0.178, value) *
                mix(1, 0.35 + 0.65 * level, 0.55);
            const red = (0.55 * field.data[fieldIndex] + 0.03 * 255 - 0.6 * BACKGROUND) * alpha;
            const green = (0.55 * field.data[fieldIndex + 1] + 0.03 * 255 - 0.6 * BACKGROUND) * alpha;
            const blue = (0.55 * field.data[fieldIndex + 2] + 0.03 * 255 - 0.6 * BACKGROUND) * alpha;
            for (let gy = 0; gy < spriteHeight && y + gy < output.height; gy++) {
                const dst = (y + gy) * output.width + x;
                let src = (gy * stride + index * spriteWidth) * 4 + 3;
                for (let gx = 0; gx < spriteWidth && x + gx < output.width; gx++, src += 4) {
                    const mask = masks[src] * opacity[x + gx];
                    if (!mask) continue;
                    const color = pixels[dst + gx];
                    pixels[dst + gx] = pack(
                        (color & 255) + mask * red,
                        ((color >> 8) & 255) + mask * green,
                        ((color >> 16) & 255) + mask * blue,
                    );
                }
            }
        }
    }

    function draw(now: number) {
        if (last) elapsed += (now - last) / 1000;
        last = now;
        const reveal = reducedMotion.matches ? 1 : clamp(elapsed / INTRO_SECONDS);
        updateField(elapsed * 0.3, reveal);
        drawBase(Math.floor(elapsed * 15));
        drawGlyphs(elapsed * 0.6);
        context!.putImageData(output, 0, 0);
    }

    function frame(now: number) {
        animationId = 0;
        if (document.hidden || !width) return;
        if (!last || reducedMotion.matches || now - last >= FRAME_INTERVAL - 2) draw(now);
        if (!reducedMotion.matches) animationId = requestAnimationFrame(frame);
    }

    function resize() {
        const nextWidth = canvas.clientWidth;
        const nextHeight = canvas.clientHeight;
        if (!nextWidth || !nextHeight || (nextWidth === width && nextHeight === height)) return;
        width = nextWidth;
        height = nextHeight;
        const ratio = Math.min(1, Math.sqrt(PIXEL_BUDGET / (width * height)));
        canvas.width = Math.max(1, Math.round(width * ratio));
        canvas.height = Math.max(1, Math.round(height * ratio));
        output = context!.createImageData(canvas.width, canvas.height);
        pixels = new Uint32Array(output.data.buffer);
        field = context!.createImageData(Math.max(2, Math.ceil(canvas.width / 13)), Math.max(2, Math.ceil(canvas.height / 13)));
        atlas = makeGlyphMasks(ratio);
        coverage = new Float32Array(field.width * field.height);
        brightness = new Float32Array(coverage.length);
        row = new Float32Array(field.width * 4);
        function samplePosition(pixel: number, size: number, samples: number) {
            const point = Math.max(0, (pixel + 0.5) / size * samples - 0.5);
            const index = Math.min(samples - 2, Math.floor(point));
            return { index, weight: clamp(point - index) };
        }
        horizontal = Array.from({ length: canvas.width }, (_, x) => {
            const { index, weight } = samplePosition(x, canvas.width, field.width);
            return { column: index, weight };
        });
        vertical = Array.from({ length: canvas.height }, (_, y) => {
            const { index, weight } = samplePosition(y, canvas.height, field.height);
            return { row: index, weight };
        });
        // Match the backdrop's opacity and content mask inside the bitmap.
        // This lets the browser composite one opaque surface on this path.
        updateOpacity();

        const columns = Math.ceil(width / CELL_WIDTH);
        const rows = Math.ceil(height / CELL_HEIGHT);
        const dx = width / columns;
        const dy = height / rows;
        cells = Array.from({ length: rows * columns }, (_, index) => {
            const column = index % columns;
            const row = Math.floor(index / columns);
            const bottomRow = rows - 1 - row;
            const sampleX = Math.floor((column + 0.5) / columns * field.width);
            const sampleY = Math.floor((row + 0.5) / rows * field.height);
            return {
                x: Math.max(0, Math.round((column + 0.5) * dx * ratio - atlas.width / 2)),
                y: Math.max(0, Math.round((row + 0.5) * dy * ratio - atlas.height / 2)),
                sample: sampleY * field.width + sampleX,
                pick: hash(column, bottomRow),
                level: hash(column * 1.73 + 4.1, bottomRow * 1.73 + 4.1),
                salt: index * 2.31,
            };
        });
        if (!document.hidden) draw(performance.now());
    }

    function wake() {
        cancelAnimationFrame(animationId);
        animationId = 0;
        last = 0;
        if (reducedMotion.matches) elapsed = Math.max(elapsed, INTRO_SECONDS);
        if (!document.hidden) animationId = requestAnimationFrame(frame);
    }

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    document.addEventListener('visibilitychange', wake);
    reducedMotion.addEventListener('change', wake);
    resize();
    wake();
    return () => {
        cancelAnimationFrame(animationId);
        resizeObserver.disconnect();
        document.removeEventListener('visibilitychange', wake);
        reducedMotion.removeEventListener('change', wake);
    };
}

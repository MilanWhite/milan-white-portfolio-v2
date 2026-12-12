import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { cpus, tmpdir, totalmem } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs, promisify } from 'node:util';

const run = promisify(execFile);
const debug = process.env.PORTFOLIO_BENCHMARK_DEBUG ? console.error : () => {};
const { values: options } = parseArgs({ options: {
    dist: { type: 'string', default: 'dist' },
    candidate: { type: 'string', multiple: true },
    viewport: { type: 'string', default: '1920x1080' },
    runs: { type: 'string', default: '3' },
    seconds: { type: 'string', default: '8' },
    cpu: { type: 'string', default: '1' },
    scroll: { type: 'boolean' },
    software: { type: 'boolean' },
    'gpu-power': { type: 'boolean' },
} });

const [width, height] = options.viewport.split('x').map(Number);
const repeats = Number(options.runs);
const seconds = Number(options.seconds);
const cpu = Number(options.cpu);
if (!/^\d+x\d+$/.test(options.viewport) || width < 320 || height < 320 ||
    !Number.isSafeInteger(repeats) || repeats < 1 || !Number.isFinite(seconds) || seconds < 3 ||
    !Number.isFinite(cpu) || cpu < 1) {
    throw new Error('Use a viewport of at least 320x320, at least one integer run, at least three seconds, and a CPU slowdown of 1 or higher.');
}

const browserPaths = process.platform === 'win32' ? [
    ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
        .filter(Boolean).map(root => join(root, 'Google/Chrome/Application/chrome.exe')),
    join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe'),
] : process.platform === 'darwin' ? [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
] : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
const executable = process.env.CHROME_PATH || browserPaths.find(existsSync);
if (!executable) throw new Error('Set CHROME_PATH to the Chrome, Chromium, or Edge executable.');

const backgroundIsland = /<astro-island\b(?=[^>]*\bcomponent-url="[^"]*\/Background\.[^"]+\.js")[^>]*>[\s\S]*?<\/astro-island>/g;
const baseline = resolve(options.dist);
const pages = new Map();
const candidates = (options.candidate ?? []).map((path, index) => [`candidate-${index + 1}`, resolve(path)]);
for (const [mode, root] of [['off', baseline], ['on', baseline], ...candidates]) {
    const page = await readFile(join(root, 'index.html'), 'utf8');
    const withoutBackground = page.replace(backgroundIsland, '');
    if (mode === 'off' && withoutBackground === page) {
        throw new Error('Could not find the background in the production homepage.');
    }
    pages.set(mode, { root, html: mode === 'off' ? withoutBackground : page });
}

const mime = {
    '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png',
    '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.ico': 'image/x-icon',
};
// Separate origins keep each build's absolute asset URLs working.
function createSite({ root, html }) {
    return createServer(async (request, response) => {
        try {
            const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
            if (pathname === '/') {
                response.setHeader('Content-Type', 'text/html; charset=utf-8');
                response.end(html);
                return;
            }
            const file = resolve(root, `.${pathname}`);
            if (!file.startsWith(`${root}${sep}`) || !(await stat(file)).isFile()) throw new Error();
            response.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream');
            response.end(await readFile(file));
        } catch {
            response.writeHead(404).end();
        }
    });
}

async function connect(profile, chrome) {
    let endpoint;
    for (let attempt = 0; attempt < 100 && !endpoint; attempt++) {
        if (chrome.exitCode !== null) throw new Error(`Chromium exited with code ${chrome.exitCode}.`);
        const activePort = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
        const [port, path] = activePort.trim().split(/\r?\n/);
        if (path) endpoint = `ws://127.0.0.1:${port}${path}`;
        else await delay(100);
    }
    if (!endpoint) throw new Error('Chromium did not open its local DevTools endpoint.');

    const socket = new WebSocket(endpoint);
    await once(socket, 'open', { signal: AbortSignal.timeout(10_000) });
    const pending = new Map();
    let nextId = 0;
    socket.addEventListener('message', ({ data }) => {
        const message = JSON.parse(data);
        const callback = pending.get(message.id);
        if (callback) callback(message);
    });
    socket.addEventListener('close', () => {
        for (const callback of pending.values()) callback({ error: { message: 'Chromium disconnected' } });
    });
    function send(method, params = {}, sessionId) {
        debug(method);
        if (socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Chromium disconnected.'));
        return new Promise((resolve, reject) => {
            const id = ++nextId;
            const timer = setTimeout(() => {
                pending.delete(id);
                reject(new Error(`Timed out waiting for ${method}`));
            }, method === 'Browser.close' || method === 'Target.closeTarget' ? 5_000 : 20_000);
            pending.set(id, ({ result, error }) => {
                clearTimeout(timer);
                pending.delete(id);
                if (error) reject(new Error(`${method}: ${error.message}`));
                else resolve(result);
            });
            socket.send(JSON.stringify({ id, method, params, sessionId }));
        });
    }
    return { send, close: () => socket.close() };
}

// Runs before the site's scripts. Count submits to the canvas framebuffer,
// which corresponds to the final composite pass in GradientASCII.
function instrumentPage() {
    const samples = window.backgroundBenchmark = { frames: [], gaps: [], longTasks: [], lcp: null };
    const gl = window.WebGL2RenderingContext?.prototype;
    if (gl) {
        const { bindFramebuffer, drawArrays } = gl;
        const offscreen = new WeakMap();
        gl.bindFramebuffer = function (target, framebuffer) {
            if (target !== this.READ_FRAMEBUFFER) offscreen.set(this, framebuffer);
            return bindFramebuffer.call(this, target, framebuffer);
        };
        gl.drawArrays = function (...args) {
            const result = drawArrays.apply(this, args);
            if (!offscreen.get(this) && this.canvas.closest('.backdrop')) {
                if (!samples.renderer) {
                    const info = this.getExtension('WEBGL_debug_renderer_info');
                    samples.renderer = info ? this.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'WebGL renderer hidden';
                }
                samples.frames.push(performance.now());
            }
            return result;
        };
    }
    const putImageData = CanvasRenderingContext2D.prototype.putImageData;
    CanvasRenderingContext2D.prototype.putImageData = function (...args) {
        if (this.canvas.matches('[data-ascii-glyphs]')) {
            samples.renderer = 'Canvas 2D';
            samples.frames.push(performance.now());
        }
        return putImageData.apply(this, args);
    };
    new PerformanceObserver(list => {
        samples.lcp = list.getEntries().at(-1).startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(list => {
        for (const { startTime, duration } of list.getEntries()) samples.longTasks.push([startTime, duration]);
    }).observe({ type: 'longtask', buffered: true });

    let previous;
    function frame(now) {
        if (previous) samples.gaps.push([now, now - previous]);
        previous = now;
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
}

const round = (value, digits = 1) => Number(value.toFixed(digits));
const mib = bytes => round(bytes / 2 ** 20);
function percentile(values, fraction) {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.ceil(sorted.length * fraction) - 1] ?? null;
}
function median(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const middle = Math.floor(sorted.length / 2);
    return round((sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2);
}

async function residentMemory(processes) {
    const ids = processes.map(({ id }) => id);
    if (!ids.length) return new Map();
    if (process.platform === 'win32') {
        const { stdout } = await run('powershell.exe', ['-NoProfile', '-Command',
            `Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { '{0} {1}' -f $_.Id,$_.WorkingSet64 }; exit 0`,
        ], { windowsHide: true });
        return new Map(stdout.trim().split(/\r?\n/).filter(Boolean).map(line => line.trim().split(/\s+/).map(Number)));
    }
    const { stdout } = await run('ps', ['-p', ids.join(','), '-o', 'pid=', '-o', 'rss=']);
    return new Map(stdout.trim().split('\n').filter(Boolean).map(line => {
        const [id, kib] = line.trim().split(/\s+/).map(Number);
        return [id, kib * 1024];
    }));
}

const nvidiaArgs = ['--id=0', '--query-gpu=power.draw,utilization.gpu', '--format=csv,noheader,nounits'];
if (options['gpu-power']) await run('nvidia-smi', nvidiaArgs);

async function sample(send, url, mode, pass) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const tab = (method, params) => send(method, params, sessionId);
    async function evaluate(expression) {
        const { result, exceptionDetails } = await tab('Runtime.evaluate', { expression, returnByValue: true });
        if (exceptionDetails) throw new Error(`${expression}: ${exceptionDetails.exception?.description || exceptionDetails.text}`);
        return result.value;
    }
    let power;
    const powerSamples = [];
    try {
        await tab('Page.enable');
        await tab('Performance.enable');
        await tab('Network.enable');
        await tab('Network.setCacheDisabled', { cacheDisabled: true });
        await tab('Network.setBlockedURLs', { urls: ['https://*'] });
        await tab('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await tab('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
        await tab('Emulation.setCPUThrottlingRate', { rate: cpu });
        await tab('Page.addScriptToEvaluateOnNewDocument', { source: `(${instrumentPage})()` });
        const navigation = await tab('Page.navigate', { url });
        if (navigation.errorText) throw new Error(navigation.errorText);
        for (let attempt = 0; attempt < 120; attempt++) {
            if (await evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete'`)) break;
            if (attempt === 119) throw new Error(`Page did not finish loading at ${url}`);
            await delay(100);
        }
        await delay(4_000);

        if (options['gpu-power']) {
            power = spawn('nvidia-smi', [...nvidiaArgs, '--loop-ms=1000'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
            let partial = '';
            power.stdout.setEncoding('utf8').on('data', chunk => {
                const lines = (partial + chunk).split('\n');
                partial = lines.pop();
                for (const line of lines) powerSamples.push(line.trim().split(',').map(Number));
            });
        }

        const begin = await evaluate('performance.now()');
        if (options.scroll) {
            await evaluate(`addEventListener('scroll', () => {
                backgroundBenchmark.maxScrollY = Math.max(scrollY, backgroundBenchmark.maxScrollY || 0);
            }, { passive: true })`);
        }
        const before = await send('SystemInfo.getProcessInfo');
        const start = performance.now();
        if (options.scroll) {
            // Alternate wheel direction and leave no long idle periods in the sample.
            for (let step = 0; performance.now() - start < seconds * 1000; step++) {
                await tab('Input.dispatchMouseEvent', {
                    type: 'mouseWheel', x: Math.floor(width / 2), y: Math.floor(height / 2),
                    deltaX: 0, deltaY: step % 24 < 12 ? 135 : -135,
                });
                await delay(65);
            }
        } else {
            await delay(seconds * 1000);
        }
        const after = await send('SystemInfo.getProcessInfo');
        const elapsed = (performance.now() - start) / 1000;
        power?.kill();
        power = undefined;
        const page = await evaluate(`(() => {
            const { frames, gaps, longTasks, lcp, renderer, maxScrollY } = backgroundBenchmark;
            const canvas = document.querySelector('.backdrop canvas');
            const gl = renderer && renderer !== 'Canvas 2D' ? canvas?.getContext('webgl2') : null;
            return {
                renderer, buffer: canvas ? [canvas.width, canvas.height] : null,
                viewport: [innerWidth, innerHeight],
                backdrop: canvas ? [canvas.clientWidth, canvas.clientHeight] : null,
                contextLost: gl?.isContextLost(),
                fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
                lcp, firstDraw: frames[0],
                startupBlocking: longTasks.filter(([at]) => at < 3000).reduce((sum, [, time]) => sum + Math.max(0, time - 50), 0),
                frames: frames.filter(at => at >= ${begin}).length,
                rafGaps: gaps.filter(([at]) => at >= ${begin}).map(([, gap]) => gap),
                maxScrollY,
            };
        })()`);
        const { metrics } = await tab('Performance.getMetrics');
        const previous = new Map(before.processInfo.map(item => [item.id, item.cpuTime]));
        const processes = after.processInfo.filter(item => ['renderer', 'gpu'].includes(item.type.toLowerCase()));
        const resident = await residentMemory(processes);
        function sum(type, measure) {
            const values = processes.filter(item => item.type.toLowerCase() === type).map(measure).filter(Number.isFinite);
            return values.length ? values.reduce((total, value) => total + value, 0) : null;
        }
        const processCPU = type => sum(type, ({ id, cpuTime }) => previous.has(id) ? (cpuTime - previous.get(id)) * 100 / elapsed : null);
        const processMemory = type => sum(type, ({ id }) => resident.get(id));
        const rendererMemory = processMemory('renderer');
        const gpuMemory = processMemory('gpu');
        const rendererCPU = processCPU('renderer');
        const gpuCPU = processCPU('gpu');
        const rafGapP95 = percentile(page.rafGaps, 0.95);
        return {
            mode, pass, renderer: page.renderer, buffer: page.buffer?.join('x') ?? 'off',
            viewport: page.viewport.join('x'), backdrop: page.backdrop?.join('x'), contextLost: page.contextLost,
            fcpMs: page.fcp == null ? null : round(page.fcp), lcpMs: page.lcp == null ? null : round(page.lcp),
            firstDrawMs: page.firstDraw == null ? null : round(page.firstDraw),
            startupBlockingMs: round(page.startupBlocking),
            canvasFps: round(page.frames / elapsed),
            rafGapP95Ms: rafGapP95 === null ? null : round(rafGapP95),
            rafGapsOver25Pct: page.rafGaps.length ? round(100 * page.rafGaps.filter(gap => gap > 25).length / page.rafGaps.length) : null,
            rendererCpuPctOfCore: rendererCPU === null ? null : round(rendererCPU),
            gpuProcessCpuPctOfCore: gpuCPU === null ? null : round(gpuCPU),
            rendererRssMiB: rendererMemory === null ? null : mib(rendererMemory),
            gpuProcessRssMiB: gpuMemory === null ? null : mib(gpuMemory),
            jsHeapMiB: mib(metrics.find(metric => metric.name === 'JSHeapUsedSize').value),
            ...(options.scroll ? { maxScrollY: round(page.maxScrollY || 0) } : {}),
            ...(options['gpu-power'] ? { gpuBoardW: median(powerSamples.map(([watts]) => watts)), gpuBusyPct: median(powerSamples.map(([, busy]) => busy)) } : {}),
        };
    } finally {
        power?.kill();
        await send('Target.closeTarget', { targetId }).catch(error => debug(error.message));
    }
}

const profile = await mkdtemp(join(tmpdir(), 'portfolio-benchmark-'));
const sites = new Map();
let chrome;
let devtools;
try {
    for (const [mode, page] of pages) {
        const server = createSite(page);
        server.listen(0, '127.0.0.1');
        sites.set(mode, server);
        await once(server, 'listening');
    }
    chrome = spawn(executable, [
        '--headless', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
        `--window-size=${width},${height}`,
        '--remote-debugging-port=0', `--user-data-dir=${profile}`,
        ...(options.software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
        'about:blank',
    ], { stdio: ['ignore', 'ignore', process.env.PORTFOLIO_BENCHMARK_DEBUG ? 'inherit' : 'ignore'], windowsHide: true });
    await once(chrome, 'spawn');
    devtools = await connect(profile, chrome);
    const { send } = devtools;
    const browser = await send('Browser.getVersion');
    console.log(`${browser.product} | ${cpus()[0]?.model} | ${cpus().length} logical CPUs | ${mib(totalmem())} MiB host RAM`);
    console.log(`${width}x${height} at DPR 1 | ${cpu}x CPU slowdown | ${options.scroll ? 'wheel scrolling' : 'idle'} | ${seconds}s sample after 4s warmup`);

    const results = [];
    const modes = [...sites.keys()];
    for (let index = 0; index < repeats; index++) {
        const offset = index % modes.length;
        for (const mode of [...modes.slice(offset), ...modes.slice(0, offset)]) {
            const { port } = sites.get(mode).address();
            const result = await sample(send, `http://127.0.0.1:${port}/`, mode, index + 1);
            if (mode !== 'off' && !result.firstDrawMs) console.warn('The enabled background submitted no frames. Check browser canvas support.');
            if (result.viewport !== options.viewport || result.contextLost) {
                console.warn('Chromium reported a changed viewport or lost WebGL context. Check this run against its repeats.');
            }
            console.log(JSON.stringify(result));
            results.push(result);
            await delay(500);
        }
    }
    console.log('Medians across runs');
    console.table(modes.map(mode => {
        const rows = results.filter(result => result.mode === mode);
        const metrics = Object.keys(rows[0]).filter(name => rows.some(row => Number.isFinite(row[name])) && name !== 'pass');
        return { mode, buffer: rows[0].buffer, ...Object.fromEntries(metrics.map(name => [name, median(rows.map(row => row[name]))])) };
    }));
} finally {
    if (devtools && chrome.exitCode === null) {
        const exited = once(chrome, 'exit');
        await devtools.send('Browser.close').catch(() => {});
        await Promise.race([exited, delay(3_000, undefined, { ref: false })]);
    }
    devtools?.close();
    if (chrome?.exitCode === null) chrome.kill();
    for (const server of sites.values()) server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }).catch(error => console.warn(error.message));
}

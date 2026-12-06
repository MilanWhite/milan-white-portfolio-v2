const GAP = 1000 / 30 - 4;

let last = 0;
let ids = 0;
const waiting = new Map<number, number>();

export function nextFrame(callback: FrameRequestCallback): number {
    const id = ++ids;
    const wait = (now: number) => {
        if (now - last < GAP) {
            waiting.set(id, requestAnimationFrame(wait));
            return;
        }
        last = now;
        waiting.delete(id);
        callback(now);
    };
    waiting.set(id, requestAnimationFrame(wait));
    return id;
}

export function cancelFrame(id: number) {
    const frame = waiting.get(id);
    if (frame !== undefined) cancelAnimationFrame(frame);
    waiting.delete(id);
}

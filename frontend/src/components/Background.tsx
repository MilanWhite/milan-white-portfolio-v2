import { useEffect, useRef, useState } from "react";
import GradientASCII from "./GradientASCII";

const COLORS = ["#12306e", "#2f6fd6", "#7cc4ff", "#1d4ed8"];
type PreviewMode = "auto" | "canvas";

function CanvasFallback({ reveal }: { reveal: number }) {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        let cancelled = false;
        let stop: (() => void) | undefined;
        void import("./ascii-background").then(({ animateAsciiBackground }) => {
            if (!cancelled && ref.current) stop = animateAsciiBackground(ref.current, reveal);
        });
        return () => {
            cancelled = true;
            stop?.();
        };
    }, [reveal]);

    return <canvas ref={ref} className="absolute inset-0 block h-full w-full" data-ascii-glyphs />;
}

export default function Background() {
    const [ready, setReady] = useState(false);
    const [fallbackReveal, setFallbackReveal] = useState<number | null>(null);
    const [preview, setPreview] = useState<PreviewMode | null>(null);

    useEffect(() => {
        const requested = new URLSearchParams(location.search).get("background");
        const motion = matchMedia("(prefers-reduced-motion: reduce)");
        const handleMotionChange = () => {
            if (motion.matches) setFallbackReveal(1);
        };
        let frame = requestAnimationFrame(() => {
            frame = requestAnimationFrame(() => {
                if (requested === "auto" || requested === "canvas") setPreview(requested);
                if (requested === "canvas") setFallbackReveal(0);
                handleMotionChange();
                setReady(true);
            });
        });
        motion.addEventListener("change", handleMotionChange);
        return () => {
            cancelAnimationFrame(frame);
            motion.removeEventListener("change", handleMotionChange);
        };
    }, []);

    const usingCanvas = fallbackReveal !== null;
    return (
        <>
            <div
                className={usingCanvas ? "backdrop" : "backdrop opacity-60"}
                data-ascii-raster={usingCanvas ? "" : undefined}
                aria-hidden="true"
            >
                {ready && (usingCanvas ? <CanvasFallback reveal={fallbackReveal} /> : (
                    <GradientASCII
                        colors={COLORS}
                        fontFamily="ui-monospace, Menlo, Consolas, monospace"
                        speed={0.6}
                        dpr={1}
                        maxPixels={1920 * 1080}
                        mouseInteraction={false}
                        clickEffect="none"
                        onFallback={setFallbackReveal}
                    />
                ))}
            </div>
            {preview && (
                <aside className="fixed right-4 bottom-4 z-50 flex items-center gap-3 rounded border border-edge bg-panel px-3 py-2 text-xs" aria-label="Background preview">
                    <span>{usingCanvas ? "Canvas 2D" : "WebGL"}</span>
                    {preview === "canvas" ? (
                        <a className="text-dim underline hover:text-ink" href="?background=auto">Compare with Auto</a>
                    ) : (
                        <a className="text-dim underline hover:text-ink" href="?background=canvas">Compare with Canvas 2D</a>
                    )}
                </aside>
            )}
        </>
    );
}

import GradientASCII from "./GradientASCII";

export default function Background() {
    return (
        <div className="backdrop opacity-60" aria-hidden="true">
            <GradientASCII
                colors={["#12306e", "#2f6fd6", "#7cc4ff", "#1d4ed8"]}
                fontFamily="ui-monospace, Menlo, Consolas, monospace"
                speed={0.6}
                dpr={1}
                mouseInteraction={false}
                clickEffect="none"
            />
        </div>
    );
}

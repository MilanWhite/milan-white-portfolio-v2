import { useEffect, useState } from "react";
import { getContributions, type Day } from "../lib/github";

const LEVELS = ["#242424", "#454545", "#737373", "#a3a3a3", "#d4d4d4"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WIDTH = 598;
const LEFT = 25;
const TOP = 17;

const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export default function GitHubChart({ user, initial }: { user: string; initial: Day[] | null }) {
    const [days, setDays] = useState(initial);

    useEffect(() => {
        getContributions(user).then((latest) => latest && setDays(latest));
    }, [user]);

    if (!days) return null;

    const offset = weekday(days[0].date);
    const weeks = Math.ceil((offset + days.length) / 7);
    const step = (WIDTH - LEFT) / weeks;
    const size = step - 2;
    const total = days.reduce((sum, day) => sum + day.count, 0).toLocaleString("en-CA");
    const x = (i: number) => LEFT + Math.floor((offset + i) / 7) * step;
    const y = (row: number) => TOP + row * step;

    return (
        <>
            <div className="mt-5 flex justify-end overflow-hidden">
                <svg
                    viewBox={`0 0 ${WIDTH} ${TOP + step * 7}`}
                    className="w-full min-w-[598px] shrink-0 fill-dim text-[9px]"
                    role="img"
                    aria-label={`GitHub chart: ${total} contributions in the last year`}
                >
                    {["Mon", "Wed", "Fri"].map((name, i) => (
                        <text key={name} x={0} y={y(i * 2 + 1) + size - 1}>
                            {name}
                        </text>
                    ))}
                    {days.map(({ date }, i) =>
                        date.endsWith("-01") && x(i) < WIDTH - 20 ? (
                            <text key={date} x={x(i)} y={9}>
                                {MONTHS[Number(date.slice(5, 7)) - 1]}
                            </text>
                        ) : null,
                    )}
                    {days.map(({ date, count, level }, i) => (
                        <rect
                            key={date}
                            x={x(i)}
                            y={y((offset + i) % 7)}
                            width={size}
                            height={size}
                            rx={2}
                            fill={LEVELS[level]}
                        >
                            <title>{`${count} on ${date}`}</title>
                        </rect>
                    ))}
                </svg>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-dim">
                <p>{total} contributions in the last year</p>
                <p className="flex items-center gap-1" aria-hidden="true">
                    Less
                    {LEVELS.map((color) => (
                        <span
                            key={color}
                            className="size-[9px] rounded-[2px]"
                            style={{ background: color }}
                        />
                    ))}
                    More
                </p>
            </div>
        </>
    );
}

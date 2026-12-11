export type Day = { date: string; count: number; level: number };

export async function getContributions(user: string): Promise<Day[] | null> {
    try {
        const response = await fetch(
            `https://github-contributions-api.jogruber.de/v4/${user}?y=last`,
            { signal: AbortSignal.timeout(8000) },
        );
        if (!response.ok) return null;
        const { contributions } = (await response.json()) as { contributions?: Day[] };
        return contributions?.length ? contributions : null;
    } catch {
        return null;
    }
}

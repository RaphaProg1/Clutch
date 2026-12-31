import type { CoachData } from "./coach-engine";
export type Period = "week" | "month";
export type ProgressPoint = { start: number; matches: number; positive: number; negative: number };

function periodStart(date: number, period: Period): number {
  const value = new Date(date);
  if (period === "month") return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1);
  const weekday = (value.getUTCDay() + 6) % 7;
  return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate() - weekday);
}

export function progressPoints(data: CoachData, mode: string, peripheral: string, period: Period): ProgressPoint[] {
  const selected = data.matches.filter((match) => match.reviewed && match.mode === mode && match.peripheral === peripheral && Number.isFinite(match.date));
  const matches = new Map(selected.map((match) => [match.id, match]));
  const buckets = new Map<number, ProgressPoint>();
  for (const match of selected) {
    const start = periodStart(match.date, period);
    const point = buckets.get(start) ?? { start, matches: 0, positive: 0, negative: 0 };
    point.matches++;
    buckets.set(start, point);
  }
  for (const observation of data.observations) {
    const match = matches.get(observation.match_id);
    if (!match || observation.confidence <= 0) continue;
    const point = buckets.get(periodStart(match.date, period))!;
    if (observation.positive) point.positive++;
    else point.negative++;
  }
  return [...buckets.values()].sort((a, b) => a.start - b.start).slice(-8);
}

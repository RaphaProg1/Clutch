export type PracticeResult = {
  date: number;
  mode: string;
  peripheral: string;
  hits: number;
  shots: number;
  elapsed: number;
};
export type Comparison = {
  mode: string;
  seconds: number;
  before: number;
  after: number;
  beforeCount: number;
  afterCount: number;
};

const WINDOW = 14 * 86400000;
export function comparePractice(records: PracticeResult[], changedAt: number, nextChange: number, peripheral: string): Comparison[] {
  const buckets = new Map<string, { before: number[]; after: number[]; mode: string; seconds: number }>();
  for (const row of records) {
    if (row.peripheral !== peripheral || row.shots <= 0 || row.hits < 0 || row.hits > row.shots || row.elapsed < 1000) continue;
    const seconds = Math.round(row.elapsed / 10000) * 10;
    const key = `${row.mode}:${seconds}`;
    const bucket = buckets.get(key) ?? { before: [], after: [], mode: row.mode, seconds };
    const percent = 100 * row.hits / row.shots;
    if (row.date >= changedAt - WINDOW && row.date < changedAt) bucket.before.push(percent);
    if (row.date >= changedAt && row.date < Math.min(changedAt + WINDOW, nextChange)) bucket.after.push(percent);
    buckets.set(key, bucket);
  }
  return [...buckets.values()].filter((b) => b.before.length >= 3 && b.after.length >= 3).map((b) => ({
    mode: b.mode,
    seconds: b.seconds,
    before: b.before.reduce((a, n) => a + n, 0) / b.before.length,
    after: b.after.reduce((a, n) => a + n, 0) / b.after.length,
    beforeCount: b.before.length,
    afterCount: b.after.length,
  }));
}

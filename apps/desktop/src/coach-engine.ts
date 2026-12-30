export type Evidence = {
  match_id: number;
  ms: number;
  category: string;
  positive: boolean;
  severity: number;
  confidence: number;
  note: string;
};
export type Match = {
  id: number;
  segment: number;
  mode: string;
  peripheral: string;
  reviewed: boolean;
  date: number;
};
export type CoachData = { matches: Match[]; observations: Evidence[] };
export function diagnose(
  data: CoachData,
  mode: string,
  peripheral: string,
  now = Date.now(),
) {
  const matches = data.matches.filter(
    (m) => m.reviewed && m.mode === mode && m.peripheral === peripheral,
  );
  const byId = new Map(matches.map((m) => [m.id, m]));
  const groups = new Map<
    string,
    { bad: number; total: number; ids: Set<number>; evidence: Evidence[] }
  >();
  for (const e of data.observations) {
    const m = byId.get(e.match_id);
    if (
      !m ||
      !Number.isFinite(e.confidence) ||
      e.confidence <= 0 ||
      e.confidence > 1 ||
      e.severity < 1 ||
      e.severity > 3
    )
      continue;
    const g = groups.get(e.category) ?? {
      bad: 0,
      total: 0,
      ids: new Set<number>(),
      evidence: [],
    };
    const w = e.confidence * 2 ** (-Math.max(0, now - m.date) / 2592000000);
    g.total += w;
    g.ids.add(m.id);
    if (!e.positive) {
      g.bad += (w * e.severity) / 3;
      g.evidence.push(e);
    }
    groups.set(e.category, g);
  }
  const categories = [...groups]
    .map(([category, g]) => ({
      category,
      priority: g.total ? g.bad / g.total : 0,
      support: g.ids.size,
      evidence: g.evidence
        .sort((a, b) => b.severity * b.confidence - a.severity * a.confidence)
        .slice(0, 5),
    }))
    .sort((a, b) => b.priority - a.priority);
  return {
    matches: matches.length,
    eligible: matches.length >= 7,
    categories,
    recommendations:
      matches.length >= 7
        ? categories.filter(
            (c) => c.support >= 3 && c.priority > 0 && c.evidence.length >= 2,
          )
        : [],
  };
}

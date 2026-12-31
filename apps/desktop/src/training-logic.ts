export type Drill = "flick" | "tracking" | "reflex" | "precision" | "switch" | "moving" | "movement" | "recoil";

export function recoilStep(shot: number): [number, number] {
  return [0.018, (shot % 2 === 0 ? 1 : -1) * 0.006];
}

export function targetRadius(drill: Drill): number {
  return drill === "precision" ? 0.24 : drill === "tracking" ? 0.5 : 0.4;
}

export function adaptRadius(radius: number, hits: number, attempts: number): number {
  if (attempts < 10 || hits < 0 || hits > attempts) return radius;
  const accuracy = hits / attempts;
  if (accuracy >= 0.8) return Math.max(0.18, Math.round(radius * 0.88 * 1000) / 1000);
  if (accuracy <= 0.4) return Math.min(0.65, Math.round(radius * 1.12 * 1000) / 1000);
  return radius;
}

export function nextSwitchSide(previous: number): number {
  return previous >= 0 ? -1 : 1;
}

import { expect, it } from "vitest";
import { progressPoints } from "./progress";
import type { CoachData } from "./coach-engine";

it("groups only evidence from reviewed matches in the selected profile", () => {
  const first = Date.UTC(2026, 11, 28);
  const second = Date.UTC(2027, 0, 4);
  const data: CoachData = {
    matches: [
      { id: 1, segment: 1, mode: "BR Solo", peripheral: "mouse", reviewed: true, date: first },
      { id: 2, segment: 2, mode: "BR Solo", peripheral: "mouse", reviewed: true, date: second },
      { id: 3, segment: 3, mode: "BR Solo", peripheral: "controller", reviewed: true, date: second },
      { id: 4, segment: 4, mode: "BR Solo", peripheral: "mouse", reviewed: false, date: second },
    ],
    observations: [
      { match_id: 1, ms: 100, category: "aim", positive: false, severity: 2, confidence: .8, note: "" },
      { match_id: 2, ms: 100, category: "aim", positive: true, severity: 1, confidence: .8, note: "" },
      { match_id: 3, ms: 100, category: "aim", positive: false, severity: 2, confidence: .8, note: "" },
      { match_id: 4, ms: 100, category: "aim", positive: false, severity: 2, confidence: .8, note: "" },
    ],
  };
  expect(progressPoints(data, "BR Solo", "mouse", "week")).toEqual([
    { start: first, matches: 1, positive: 0, negative: 1 },
    { start: second, matches: 1, positive: 1, negative: 0 },
  ]);
  expect(progressPoints(data, "BR Solo", "mouse", "month")).toHaveLength(2);
});

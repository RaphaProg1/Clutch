import { expect, it } from "vitest";
import { comparePractice, type PracticeResult } from "./loadout-compare";

it("compares only matching exercise, device and duration with enough sessions", () => {
  const changed = 1_800_000_000_000;
  const row = (date: number, hits: number, overrides: Partial<PracticeResult> = {}): PracticeResult => ({
    date, hits, shots: 10, elapsed: 30000, mode: "flick", peripheral: "mouse", ...overrides,
  });
  const records = [
    row(changed - 3000, 5), row(changed - 2000, 5), row(changed - 1000, 5),
    row(changed + 1000, 7), row(changed + 2000, 7), row(changed + 3000, 7),
    row(changed + 4000, 0, { peripheral: "controller" }),
    row(changed + 5000, 0, { elapsed: 60000 }),
    row(changed + 6000, 0, { mode: "tracking" }),
    row(changed + 7000, 0),
  ];
  const result = comparePractice(records, changed, changed + 6500, "mouse");
  expect(result).toEqual([{ mode: "flick", seconds: 30, before: 50, after: 70, beforeCount: 3, afterCount: 3 }]);
  expect(comparePractice(records.slice(0, 5), changed, Infinity, "mouse")).toEqual([]);
});

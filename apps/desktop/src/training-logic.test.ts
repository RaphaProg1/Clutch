import { describe, expect, it } from "vitest";
import { adaptRadius, nextSwitchSide, recoilStep, targetRadius } from "./training-logic";

describe("3D training difficulty", () => {
  it("uses a smaller precision target", () => {
    expect(targetRadius("precision")).toBeLessThan(targetRadius("flick"));
  });
  it("changes size only with a complete block of valid attempts", () => {
    expect(adaptRadius(0.4, 8, 9)).toBe(0.4);
    expect(adaptRadius(0.4, 9, 10)).toBeLessThan(0.4);
    expect(adaptRadius(0.4, 2, 10)).toBeGreaterThan(0.4);
    expect(adaptRadius(0.4, 6, 10)).toBe(0.4);
    expect(adaptRadius(0.4, 11, 10)).toBe(0.4);
  });
  it("alternates target switching sides", () => {
    expect(nextSwitchSide(1)).toBe(-1);
    expect(nextSwitchSide(-1)).toBe(1);
  });
  it("uses a bounded alternating local recoil pattern", () => {
    expect(recoilStep(1)).toEqual([0.018, -0.006]);
    expect(recoilStep(2)).toEqual([0.018, 0.006]);
  });
});

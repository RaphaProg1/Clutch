import { expect, test } from "vitest";
import { needsOnboarding } from "./onboarding-policy";

test("new accounts enter onboarding once, completed accounts bypass it", () => {
  expect(needsOnboarding({ user_metadata: {} })).toBe(true);
  expect(needsOnboarding({ user_metadata: { full_name: "Player" } })).toBe(true);
  expect(needsOnboarding({ user_metadata: { clutch_onboarding_v1: "true" } })).toBe(true);
  expect(needsOnboarding({ user_metadata: { clutch_onboarding_v1: true } })).toBe(false);
});

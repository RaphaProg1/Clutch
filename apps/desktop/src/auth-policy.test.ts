import { expect, test } from "vitest";
import {
  callbackCode,
  pendingValid,
  resendSeconds,
  EMAIL_PT,
  EMAIL_EN,
} from "./auth-policy";
test("only the registered code callback is accepted", () => {
  expect(
    callbackCode(
      "clutch://auth/callback?code=12345678-1234-1234-abcd-123456789abc",
    ),
  ).toBe("12345678-1234-1234-abcd-123456789abc");
  for (const url of [
    "https://auth/callback?code=1234567890123456",
    "clutch://evil/callback?code=1234567890123456",
    "clutch://auth/callback#access_token=secret",
    "clutch://auth/callback?code=1234567890123456&code=second",
    "clutch://user@auth/callback?code=1234567890123456",
    "clutch://auth/callback?code=1234567890123456&redirect=elsewhere",
    "clutch://auth/callback?error=denied",
  ])
    expect(() => callbackCode(url)).toThrow();
});
test("callback expiry and resend boundaries", () => {
  expect(pendingValid(1000, 901000)).toBe(false);
  expect(pendingValid(1001, 901000)).toBe(true);
  expect(pendingValid(1001, 1000)).toBe(false);
  expect(resendSeconds(60000, 0)).toBe(60);
  expect(resendSeconds(60000, 60001)).toBe(0);
});
test("email wording stays exact", () => {
  expect(EMAIL_PT).toContain("marque-o como 'Não é spam'.");
  expect(EMAIL_EN).toContain("mark the email as 'Not spam'.");
});

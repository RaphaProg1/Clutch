import { test, expect } from "vitest";
import { clock, summary, bytes, labels } from "./data";
test("long sessions", () => expect(clock(90061000)).toBe("25:01:01"));
test("empty library", () =>
  expect(summary([])).toEqual({
    sessions: 0,
    duration: 0,
    events: 0,
    storage: 0,
  }));
test("pause segments count as one session", () => {
  const r = {
    id: 1,
    started: 1,
    session: 5,
    encoder: "",
    quality: "",
    duration: 1200,
    bytes: 100,
    status: "ready",
    count: 2,
  };
  expect(
    summary([
      r,
      { ...r, id: 2 },
      { ...r, id: 3, session: 7, count: 0, duration: 0 },
    ]),
  ).toEqual({ sessions: 1, duration: 2400, events: 4, storage: 300 });
});
test("units and translation", () => {
  expect(bytes(1000000000)).toBe("1.0 GB");
  expect(labels((_, en) => en).dark).toBe("Dark frame sequence");
});

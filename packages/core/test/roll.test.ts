import { test } from "node:test";
import assert from "node:assert/strict";
import { rollDelays, splitFigure } from "../src/roll.ts";

test("only changed digits count, from the right", () => {
  assert.deepEqual(rollDelays("CA$535.00", "CA$310.00"), [0, 0, 0, 200, 100, 0, 0, 0, 0]);
  assert.deepEqual(rollDelays("CA$525.00", "CA$535.00"), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(rollDelays("1,234", "1,239"), [0, 0, 0, 0, 0]);
  assert.deepEqual(rollDelays("1,234", "2,234"), [0, 0, 0, 0, 0]);
  assert.deepEqual(rollDelays("19", "28"), [100, 0]);
});

test("a change of length lines the figures up from the right", () => {
  // "CA$0.00" → "CA$310.00": ".00" stays, the 0 before it becomes 0 (unchanged), then 1 and 3 are new.
  assert.deepEqual(rollDelays("CA$0.00", "CA$310.00"), [0, 0, 0, 100, 0, 0, 0, 0, 0]);
  assert.deepEqual(rollDelays("980 km", "1,234 km"), [300, 0, 200, 100, 0, 0, 0, 0]);
  assert.deepEqual(rollDelays("12", "3"), [0]);
  assert.deepEqual(rollDelays("12", "5"), [0]);
});

test("a figure splits around its number", () => {
  assert.deepEqual(splitFigure("CA$1,234.50"), ["CA$", "1,234.50", ""]);
  assert.deepEqual(splitFigure("980 km"), ["", "980", " km"]);
  assert.deepEqual(splitFigure("+76% on last year"), ["+", "76", "% on last year"]);
  assert.deepEqual(splitFigure("7"), ["", "7", ""]);
  assert.deepEqual(splitFigure("Not known"), ["Not known", "", ""]);
});

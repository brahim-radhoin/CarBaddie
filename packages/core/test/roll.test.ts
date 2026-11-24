import { test } from "node:test";
import assert from "node:assert/strict";
import { rollDelays } from "../src/roll.ts";

test("only changed digits count, from the right", () => {
  assert.deepEqual(rollDelays("CA$535.00", "CA$310.00"), [0, 0, 0, 200, 100, 0, 0, 0, 0]);
  assert.deepEqual(rollDelays("CA$525.00", "CA$535.00"), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(rollDelays("1,234", "1,239"), [0, 0, 0, 0, 0]);
  assert.deepEqual(rollDelays("1,234", "2,234"), [0, 0, 0, 0, 0]);
  assert.deepEqual(rollDelays("19", "28"), [100, 0]);
});

test("a change of length redraws, no delays", () => {
  assert.deepEqual(rollDelays("CA$0.00", "CA$310.00"), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

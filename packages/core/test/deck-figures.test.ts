import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_DECK_FIGURES, parseDeckFigures, serializeDeckFigures, toggleDeckFigure } from "../src/vehicles/deck-figures.ts";

test("deck figures: defaults when never chosen, none when cleared, unknown dropped, three at most", () => {
  assert.deepEqual(parseDeckFigures(null), [...DEFAULT_DECK_FIGURES]);
  assert.deepEqual(parseDeckFigures(""), []);
  assert.deepEqual(parseDeckFigures("pace,nope,pace,odometer,consumption,fuel_year"), ["pace", "odometer", "consumption"]);
  assert.equal(serializeDeckFigures(["pace", "odometer"]), "pace,odometer");
});

test("picking adds (the oldest goes past three), picking again removes", () => {
  assert.deepEqual(toggleDeckFigure(["odometer", "next_service", "spent_year"], "pace"), ["next_service", "spent_year", "pace"]);
  assert.deepEqual(toggleDeckFigure(["odometer", "pace"], "odometer"), ["pace"]);
});

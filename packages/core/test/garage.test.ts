import { test } from "node:test";
import assert from "node:assert/strict";
import { openRepository } from "../src/db/open.ts";
import { drawableBodyType, guessBodyType, isBodyTypeId } from "../src/vehicles/body-types.ts";
import { moveInGarage, moveInGarageTo, splitGarage } from "../src/vehicles/garage.ts";
import { groupByZone, zoneStatus } from "../src/maintenance/zones.ts";
import { BUILTIN_SERVICE_TYPES } from "../src/service-types/builtin.ts";
import { ZONE_OF_SLUG } from "../src/maintenance/zones.ts";
import { ValidationError } from "../src/validation.ts";
import { encodeBackup, parseBackup } from "../src/backup/format.ts";
import { BODY_TYPES } from "../src/vehicles/body-types.ts";
import { FRAME, SILHOUETTES } from "../src/vehicles/silhouettes.ts";
import { openTestDb } from "./helpers/sqlite.ts";

let wall = 1_785_000_000_000;
const clock = () => (wall += 5);
const open = () => openRepository(openTestDb(), clock);

// ── the deck ────────────────────────────────────────────────────────────────────────────────

const v = (id: string, is_favorite?: boolean | null) => ({ id, is_favorite });

test("only starred vehicles are on the deck; unset and unstarred ones are in the list, by age", () => {
  const { deck, others } = splitGarage([v("e", true), v("a"), v("d", true), v("b", false), v("c")]);
  assert.deepEqual(deck.map((x) => x.id), ["d", "e"]);
  assert.deepEqual(others.map((x) => x.id), ["a", "b", "c"]);
});

test("with nothing starred the deck is empty, however many vehicles there are", () => {
  const { deck, others } = splitGarage([v("b", false), v("a"), v("c")]);
  assert.deepEqual(deck, []);
  assert.deepEqual(others.map((x) => x.id), ["a", "b", "c"]);
  assert.deepEqual(splitGarage([]), { deck: [], others: [] });
});

test("two devices with the same vehicles see the same deck, whatever order they list them in", () => {
  const list = [v("d"), v("a"), v("c", true), v("b", false), v("e")];
  const one = splitGarage(list);
  const two = splitGarage([...list].reverse());
  assert.deepEqual(one.deck.map((x) => x.id), two.deck.map((x) => x.id));
  assert.deepEqual(one.others.map((x) => x.id), two.others.map((x) => x.id));
});

// ── the order the user arranged ─────────────────────────────────────────────────────────────

const ids = (g: { deck: { id: string }[]; others: { id: string }[] }) => [g.deck.map((x) => x.id), g.others.map((x) => x.id)];

test("the arranged order sorts the deck and the list but never changes what is on the deck", () => {
  const list = [v("a", true), v("b", true), v("c", true), v("d"), v("e")];
  assert.deepEqual(ids(splitGarage(list, ["c", "e", "a"])), [["c", "a", "b"], ["e", "d"]]);
  // No order is the order from before there was one.
  assert.deepEqual(ids(splitGarage(list, [])), ids(splitGarage(list)));
  // Ids that are gone are skipped, a repeated id counts once, vehicles not named follow by age.
  assert.deepEqual(ids(splitGarage(list, ["gone", "b", "b", "a"])), [["b", "a", "c"], ["d", "e"]]);
});

test("moving a vehicle swaps it with its neighbour in its own group, and saving that shows it so", () => {
  const list = [v("a", true), v("b", true), v("c", false), v("d", false)];
  const garage = splitGarage(list);
  const order = moveInGarage(garage, "b", -1)!;
  assert.deepEqual(ids(splitGarage(list, order)), [["b", "a"], ["c", "d"]]);
  assert.deepEqual(ids(splitGarage(list, moveInGarage(garage, "c", 1)!)), [["a", "b"], ["d", "c"]]);
  assert.equal(moveInGarage(garage, "a", -1), null, "already first on the deck");
  assert.equal(moveInGarage(garage, "c", -1), null, "the list's first doesn't jump onto the deck");
  assert.equal(moveInGarage(garage, "d", 1), null);
});

test("the garage order syncs, and an unreadable stored value is no order", async () => {
  const files = new Map<string, { name: string; content: string }>();
  let n = 0;
  const drive = {
    list: async () => [...files].map(([id, f]) => ({ id, name: f.name })),
    read: async (f: { id: string }) => JSON.parse(files.get(f.id)!.content),
    create: async (name: string, c: unknown) => void files.set(String(++n), { name, content: JSON.stringify(c) }),
    remove: async (f: { id: string }) => void files.delete(f.id),
  };
  const aDb = openTestDb();
  const a = await openRepository(aDb, clock);
  const b = await open();
  assert.deepEqual(await a.repo.getGarageOrder(), []);
  const one = await a.repo.createVehicle({ make: "Ford", model: "Fiesta", is_favorite: true });
  const two = await a.repo.createVehicle({ make: "Ford", model: "Puma", is_favorite: true });
  await a.repo.setGarageOrder([two.id, one.id]);
  await a.sync(drive);
  await b.sync(drive);
  assert.deepEqual(await b.repo.getGarageOrder(), [two.id, one.id]);
  assert.deepEqual(splitGarage(await b.repo.getAllVehicles(), await b.repo.getGarageOrder()).deck.map((x) => x.id), [two.id, one.id]);
  // It is a preference row the other preferences don't see.
  assert.deepEqual(await b.repo.getPreferences(), { currency: "USD", distance_unit: "km", volume_unit: "l" });

  await assert.rejects(a.repo.setGarageOrder([one.id, one.id]), ValidationError);
  await assert.rejects(a.repo.setGarageOrder("nope" as unknown as string[]), ValidationError);
  await aDb.run("UPDATE preferences SET value = 'not json' WHERE key = 'garage_order'");
  assert.deepEqual(await a.repo.getGarageOrder(), []);
});

// ── body type ───────────────────────────────────────────────────────────────────────────────

test("body type: known as stored, unknown or unset drawn from a guess, never rewritten", () => {
  assert.equal(drawableBodyType("motorbike", "Ford"), "motorbike");
  assert.equal(drawableBodyType("hovercraft", "Ford"), "car"); // from a newer app: drawn as the default
  assert.equal(drawableBodyType(null, "Arctic Cat"), "snowmobile");
  assert.equal(drawableBodyType(undefined, "Yamaha"), "motorbike");
  assert.equal(guessBodyType("Toyota"), "car");
  assert.ok(isBodyTypeId("car") && !isBodyTypeId("hovercraft"));
  for (const id of ["sedan", "estate", "coupe", "suv", "pickup"]) assert.equal(drawableBodyType(id, "Toyota"), id);
});

test("body type ids that have shipped stay (they are stored and synced), and every id is a valid stored value", () => {
  const ids = BODY_TYPES.map((t) => t.id as string);
  for (const shipped of ["car", "motorbike", "snowmobile", "sedan", "estate", "coupe", "suv", "pickup"]) assert.ok(ids.includes(shipped), shipped);
  for (const id of ids) assert.match(id, /^[a-z][a-z0-9_-]{0,39}$/);
});

test("every outline with wheels stands on the ground line, inside the frame", () => {
  for (const { id } of BODY_TYPES) {
    for (const w of SILHOUETTES[id].wheels) {
      assert.ok(Math.abs(w.cy + w.r - FRAME.groundY) <= 2, `${id}: tyre bottom ${w.cy + w.r}`);
      assert.ok(w.cx - w.r >= 30 && w.cx + w.r <= 302, `${id}: wheel outside the frame`);
    }
  }
});

test("a vehicle keeps a body type this app can't draw, and updates that don't mention it leave it alone", async () => {
  const { repo } = await open();
  const created = await repo.createVehicle({ make: "Ford", model: "Fiesta", body_type: "hovercraft", is_favorite: true });
  assert.equal(created.body_type, "hovercraft");
  assert.equal(created.is_favorite, true);

  const renamed = await repo.updateVehicle(created.id, { model: "Fiesta ST" });
  assert.equal(renamed.body_type, "hovercraft");
  assert.equal(renamed.is_favorite, true);

  const cleared = await repo.updateVehicle(created.id, { body_type: null, is_favorite: null });
  assert.equal(cleared.body_type, null);
  assert.equal(cleared.is_favorite, null);
});

test("new vehicles start with no body type, and unstarred once something is starred", async () => {
  const { repo } = await open();
  await repo.createVehicle({ make: "Ford", model: "Puma" }); // the first is starred
  const created = await repo.createVehicle({ make: "Ford", model: "Fiesta" });
  assert.equal(created.body_type, null);
  assert.equal(created.is_favorite, null);
});

test("a body type is a short lowercase id when written", async () => {
  const { repo } = await open();
  await assert.rejects(repo.createVehicle({ make: "Ford", model: "Fiesta", body_type: "Not Valid!" }), ValidationError);
});

test("a vehicle added while nothing is starred is starred; later ones aren't unless asked", async () => {
  const { repo } = await open();
  const first = await repo.createVehicle({ make: "Kia", model: "Rio" });
  const second = await repo.createVehicle({ make: "Kia", model: "Ceed" });
  const chosen = await repo.createVehicle({ make: "Kia", model: "Niro", is_favorite: true });
  assert.deepEqual([first.is_favorite, second.is_favorite, chosen.is_favorite], [true, null, true]);
  await repo.updateVehicle(first.id, { is_favorite: false });
  await repo.updateVehicle(chosen.id, { is_favorite: false });
  assert.equal((await repo.createVehicle({ make: "Kia", model: "Soul", is_favorite: false })).is_favorite, false, "a choice stands");
  assert.equal((await repo.createVehicle({ make: "Kia", model: "Stonic" })).is_favorite, true);
});

test("starring a vehicle puts it on the deck, unstarring takes it off", async () => {
  const a = await open();
  const created = await a.repo.createVehicle({ make: "Ford", model: "Fiesta", is_favorite: false, body_type: "car" });
  assert.equal(created.is_favorite, false);
  assert.equal(splitGarage(await a.repo.getAllVehicles()).deck.length, 0, "nothing starred: an empty deck");
  await a.repo.updateVehicle(created.id, { is_favorite: true });
  assert.deepEqual(splitGarage(await a.repo.getAllVehicles()).deck.map((x) => x.id), [created.id]);
  await a.repo.updateVehicle(created.id, { is_favorite: false });
  assert.deepEqual(splitGarage(await a.repo.getAllVehicles()).others.map((x) => x.id), [created.id]);
});

// ── backups ─────────────────────────────────────────────────────────────────────────────────

test("body type and favourite survive a backup, and backups from before them still load", async () => {
  const { repo } = await open();
  const created = await repo.createVehicle({ make: "Yamaha", model: "MT-07", body_type: "motorbike", is_favorite: true });
  const [vehicle] = await repo.getAllVehicles();
  const encoded = encodeBackup({ vehicles: [vehicle], serviceTypes: [], config: { vehicle_ids: [vehicle.id] }, exportedAt: new Date(0) });
  const back = parseBackup(JSON.parse(JSON.stringify(encoded)));
  assert.equal(back.vehicles[0].body_type, "motorbike");
  assert.equal(back.vehicles[0].is_favorite, true);
  assert.equal(created.id, vehicle.id);

  const old = JSON.parse(JSON.stringify(encoded));
  delete old.vehicles[0].body_type;
  delete old.vehicles[0].is_favorite;
  const loaded = parseBackup(old);
  assert.equal(loaded.vehicles[0].body_type, null);
  assert.equal(loaded.vehicles[0].is_favorite, null);
});

// ── zones ───────────────────────────────────────────────────────────────────────────────────

test("every built-in service type has a zone, and the ones named don't drift from the list", () => {
  for (const st of BUILTIN_SERVICE_TYPES) assert.ok(ZONE_OF_SLUG[st.slug], `${st.slug} has no zone`);
  for (const slug of Object.keys(ZONE_OF_SLUG)) assert.ok(BUILTIN_SERVICE_TYPES.some((st) => st.slug === slug), `${slug} is not a built-in`);
});

test("services go to the zone drawn, an alias, or other; whole-vehicle ones stay whole", () => {
  const svc = (slug: string | null, status: "Overdue" | "Upcoming" | "OK") => ({ slug, serviceTypeId: String(slug), name: String(slug), status, message: "" });
  const items = [
    svc("oil-change", "Overdue"),
    svc("headlight-bulb-replacement", "OK"),
    svc("cabin-air-filter-replacement", "OK"),
    svc("minor-service", "Upcoming"),
    svc(null, "Upcoming"),
    svc("tire-rotation", "Upcoming"),
  ];
  // A bike has no cabin; its headlight is its own spot.
  const bike = groupByZone(items, ["engine", "wheels", "lights"]);
  assert.deepEqual(bike.engine.map((s) => s.name), ["oil-change"]);
  assert.deepEqual(bike.lights.map((s) => s.name), ["headlight-bulb-replacement"]);
  assert.deepEqual(bike.cabin, []);
  assert.deepEqual(bike.other.map((s) => s.name).sort(), ["cabin-air-filter-replacement", "null"]);
  assert.deepEqual(bike.whole.map((s) => s.name), ["minor-service"]);
  // A car has no lights spot of its own; they go to the engine bay.
  const car = groupByZone(items, ["engine", "wheels", "underbody", "cabin"], { lights: "engine" });
  assert.deepEqual(car.engine.map((s) => s.name), ["oil-change", "headlight-bulb-replacement"]);
  assert.deepEqual(car.cabin.map((s) => s.name), ["cabin-air-filter-replacement"]);
});

test("a zone shows its worst status", () => {
  assert.equal(zoneStatus([{ status: "OK" }, { status: "Upcoming" }]), "soon");
  assert.equal(zoneStatus([{ status: "Upcoming" }, { status: "Overdue" }]), "overdue");
  assert.equal(zoneStatus([{ status: "OK" }, { status: "NeverDone" }]), "ok");
  assert.equal(zoneStatus([]), "ok");
});

// ── outlines ────────────────────────────────────────────────────────────────────────────────

test("every body type has an outline, and what it aliases is something it draws", () => {
  for (const { id } of BODY_TYPES) {
    const art = SILHOUETTES[id];
    assert.ok(art.outline.length > 20, id);
    const drawn = Object.keys(art.zones);
    assert.ok(drawn.length >= 2, id + " draws a few zones");
    for (const target of Object.values(art.alias)) assert.ok(drawn.includes(target as string), id + ": alias to a zone it does not draw");
    for (const alias of Object.keys(art.alias)) assert.ok(!drawn.includes(alias), id + ": " + alias + " is both drawn and aliased");
  }
});

test("every tap target is at least 46 units on a side (about 48dp on a card)", () => {
  for (const { id } of BODY_TYPES) {
    for (const [zone, z] of Object.entries(SILHOUETTES[id].zones)) {
      for (const hit of z!.hits) {
        const [w, h] = hit.shape === "rect" ? [hit.w, hit.h] : [hit.r * 2, hit.r * 2];
        assert.ok(w >= 46 && h >= 46, id + "/" + zone + " hit is " + w + "x" + h);
      }
    }
  }
});

test("searching service types matches the part of the vehicle as well as the name", async () => {
  const { searchServiceTypes } = await import("../src/maintenance/zones.ts");
  const types = BUILTIN_SERVICE_TYPES.map((b) => ({ name: b.name, slug: b.slug, zone: null }));
  const brakes = searchServiceTypes(types, "brakes");
  assert.equal(brakes.length, 1);
  assert.equal(brakes[0].zone, "wheels");
  assert.equal(brakes[0].types.length, types.filter((t) => ZONE_OF_SLUG[t.slug] === "wheels").length, "the whole part");
  const oil = searchServiceTypes(types, "OIL");
  assert.ok(oil.flatMap((g) => g.types).every((t) => t.name.toLowerCase().includes("oil")));
  assert.deepEqual(searchServiceTypes(types, "zzz"), []);
});

test("serviceTypeSummary reads the interval and fields in one line", async () => {
  const { serviceTypeSummary } = await import("../src/maintenance/zones.ts");
  const km = (n: number) => `${n.toLocaleString("en-US")} km`;
  assert.equal(serviceTypeSummary({ recommended_interval_km: 10000, recommended_interval_days: 365, fields: [1, 2] }, km), "Every 10,000 km or 365 days · 2 fields");
  assert.equal(serviceTypeSummary({ recommended_interval_km: null, recommended_interval_days: 1460, fields: [] }, km), `Every ${(1460).toLocaleString()} days`);
  assert.equal(serviceTypeSummary({ recommended_interval_days: 1, fields: [1] }, km), "Every 1 day · 1 field");
  assert.equal(serviceTypeSummary({}, km), "No interval");
});

test("dragging a vehicle moves it to a position in its own group and never across", () => {
  const list = [v("a", true), v("b", true), v("c", true), v("d", false), v("e", false)];
  const garage = splitGarage(list);
  assert.deepEqual(ids(splitGarage(list, moveInGarageTo(garage, "c", 0)!)), [["c", "a", "b"], ["d", "e"]]);
  assert.deepEqual(ids(splitGarage(list, moveInGarageTo(garage, "a", 9)!)), [["b", "c", "a"], ["d", "e"]], "past the end lands last");
  assert.deepEqual(ids(splitGarage(list, moveInGarageTo(garage, "e", 0)!)), [["a", "b", "c"], ["e", "d"]]);
  assert.equal(moveInGarageTo(garage, "b", 1), null, "dropped where it was");
  assert.equal(moveInGarageTo(garage, "gone", 0), null);
});

# Car Buddy — project context

The app is called **Car Buddy** (renamed from CarBaddie). Only what people see says Car Buddy; identifiers
keep `carbaddie` on purpose and must not be renamed: desktop `com.carbaddie.app` (data folder, keychain),
Android `com.carbaddie.mobile` (a new package is a new app with no data), the Expo slug, `@carbaddie/*`
packages, sync file names on Drive (`carbaddie-chg-…`, `carbaddie-sync`), storage keys and events.

Personal vehicle-maintenance tracker: one user, offline-first, desktop + phone, data in the
user's own Google Drive. Core value is the "what's due and when" engine.

## Layout (pnpm 12 monorepo, Node 22.18+ / 24 LTS, Windows dev machine)

```
apps/desktop   Tauri 2 (Rust) + React 19 + Vite + shadcn + React Query. SQLite via 4 rusqlite
               commands in src-tauri/src/db.rs (one connection; queries live in core)
apps/mobile    Expo SDK 58 + expo-router + expo-sqlite
packages/core  @carbaddie/core: types, repository (all SQL), migrations, due-date engine,
               backup format, validation; consumed as TS source (no build)
```

Commands from the repo root: `pnpm install`, `pnpm typecheck`, `pnpm test`, `pnpm desktop`, `pnpm mobile`.
CI (.github/workflows/ci.yml): frozen install, typecheck, core tests.

## Conventions

- Data types live only in `packages/core/src/types.ts` (UUID ids); each app's `src/types.ts` re-exports them.
- All data access goes through `createRepository` (`packages/core/src/db/repository.ts`) over a `SqlDriver`;
  apps only adapt their SQLite (`apps/mobile/src/db/schema.ts`, `apps/desktop/src/db.ts`) and call
  `openRepository()`. Repository methods own their transaction (`db/transaction.ts`, queued, not nestable):
  internal helpers never start one. User edits are validated in core (`validation.ts`, `ValidationError`):
  real calendar dates; visit, log, odometer and acquisition dates not after today nor before 1 January of
  model year − 1 (`vehicleStartDate`); a model year 1886..next year that leaves no history older than the
  vehicle; mileage under 2,000,000 km; custom values matching their field type (custom dates may be future);
  text trimmed, control characters stripped, length-capped. Updates check only fields whose value changes
  (forms resend everything), so old records that break a newer rule stay editable. Backup import and sync
  are never validated. Forms prevent first (calendar/input `min`/`max`, `parseWholeNumber`, `useHistoryChecks`).
  An odometer reading out of step with the vehicle's others is a warning under the field (`odometerConflict`,
  `describeOdometerConflict`), never an error: odometers get replaced.
- Schema changes go in `packages/core/src/db/migrations.ts` as a new version (`PRAGMA user_version`); never
  edit a shipped migration. Every synced row: UUID `id`, `updated_at` (HLC string), `deleted_at` tombstone,
  `device_id`. Reads filter `deleted_at IS NULL`; deletes tombstone and cascade by hand (core repository.ts).
- Built-in service types (`packages/core/src/service-types/builtin.ts`) and their default fields have fixed
  UUIDv5 ids (slug, slug/key); never change a shipped slug or field key. `db/seed.ts` runs on every open,
  adds missing ones (deleted ones stay deleted) and stamps them `SEED_STAMP` (older than any real write,
  so a fresh device's seed never overrides an edit or delete synced from elsewhere). `db/legacy.ts` merges
  the old desktop's duplicate types into built-ins once per device (`service_types.legacy_merged`).
- Money and distance (`packages/core/src/units.ts`): costs are integer thousandths of the currency (`cost_milli`,
  `*_milli`, v12; `MILLI_PER_UNIT`), shown and typed in the currency's own decimals (`currencyDecimals`: TND 3, JPY 0;
  `parseMoney`/`moneyToInput`/`moneyPlaceholder` take the currency; in a three-decimal currency "12,500" is 12.5),
  distances are km everywhere in storage and the engine. One synced `preferences` table holds `currency`
  (ISO code), `distance_unit` (km|mi) and `volume_unit` (l|gal_us|gal_uk; unset → gal_us for miles, else l);
  fuel volumes are integer millilitres (`volume_ml`). Apps show/parse through `useUnits()` (each app's src/hooks,
  identical apart from the import) and convert typed distances with `fromDisplay` before saving. Sync upgrades rows from older-schema files
  (`sync/upgrade.ts`); a new column rename needs a case there.
- Backup/Drive JSON keeps file-local integer ids (`packages/core/src/backup/format.ts`, zod), compatible with
  files from older app versions; importers always create fresh local ids.
- Core source files must not have runtime imports between each other unless they use a `.ts`
  extension (type-only imports are fine). Tests run with plain `node --test` + type stripping.
- Core tests: `packages/core/test/*.test.ts`, node:test + node:assert, inject a fixed `today`.
- Keep `@tauri-apps/*` JS packages on the same minor as the Rust crates in
  `apps/desktop/src-tauri/Cargo.lock`, or `tauri dev` reports mismatched versions.
- `.npmrc` uses `node-linker=hoisted` (needed by Expo/Metro). Builds allowed via `allowBuilds` in pnpm-workspace.yaml.
- Work branch: `claude/restructure`, pushed to github.com/brahim-radhoin/CarBaddie (default branch; no `main`
  yet). History was rewritten before the first push to drop dev DBs and the sidecar exe.
  Old per-app git dirs are archived in `.old-repos/` (ignored).
- `apps/desktop/GEMINI.md` holds the user's agent rules: plan first, minimal contained changes,
  no speculative edits, summarise every file changed.

## UI contract (desktop and mobile must read the same)

Rule: anything driven by the same data reads the same on both apps (term, number, date, status word and
colour, mode, accent). Layout may differ (sidebar vs tabs, popover vs sheet).

- Colours: one palette, `packages/core/src/theme.ts` (graphite ramp, one accent, three status colours,
  six accent choices with a light and a dark shade). Mobile builds its theme from it (`apps/mobile/src/theme.ts`);
  desktop mirrors it in `apps/desktop/src/index.css` and `test/theme.test.ts` fails when the two differ or a
  text colour drops under 4.5:1. Change a colour in core first, then the CSS.
- Primary is ink on light and off-white on dark; the accent only marks focus, selection, links, the main
  chart series and the active menu item, and the vehicle outline when the user picks "Accent" for it.
  Status colours (`danger`, `warn`, `ok`) carry meaning only.
- Vehicle views: both apps have Overview, Stats (was Costs) and Activity (desktop tabs Overview, Stats, Fuel, Activity;
  mobile tabs Overview, Activity, Stats, with Fuel a screen). Mobile Stats has four parts in `FilterChips`: Summary
  (year in review, month by month, where the money goes), Maintenance (the summary cards, spent by year (core `spendingByYear`; a running total only goes up), spent by
  service type), Fuel (`components/FuelStats.tsx`: the fuel figures and trends), Pace (pace and forecast); the
  vehicle page opens on a part with `?tab=stats&part=fuel`. The mobile Fuel screen is for logging at the pump only:
  amount, price, odometer, date, Full tank, then More details (litres, missed fill-up, station), "Fuel stats"
  (`dismissTo` the vehicle page, Stats, Fuel) and the latest five fill-ups. Overview is one list of what is due and every service type that
  matters to the vehicle (core `overviewRows`, `maintenance/overview.ts`): filter chips (`FilterChips`, both apps;
  lighter than the tabs above) Done (the default), Due, Never done, All (the vehicle's status line opens Due)
  and a sort Due soonest, Name, Last done, Most spent; due rows offer "Log this service". Stats opens with the year
  in review (core `summariseYear` / `changeFromLastYear`, `maintenance/year.ts`; a year switcher, Total spent and Fuel
  spent against the year before, visits, distance, maintenance per 1,000, average consumption, most spent on).
  Stats figures come from core `summariseCosts`
  (`maintenance/costs.ts`), Activity groups with `groupByMonth` and searches with `visitMatches`; the summary
  cards are Odometer (unit in the label), Total spent (currency in the label: `currencySymbol` over `formatAmount`,
  so three-decimal amounts fit), Last service (`formatDaysAgo`) and the status line. Charts use the accent only.
  Empty states: "No visits yet", "No service logs yet", "No logs for this service type yet", "No fill-ups yet".
- Insights (core `insights.ts`, nothing stored, same figures on both apps): the Stats view adds "Month by month"
  (maintenance and fuel, 12 months, stacked bars), "Your pace" (km a month from the last year's odometer points,
  `drivingPace`; distance by month; "Coming up" at that pace, `projectDueDates`, never-done services left out;
  "The next 12 months" expected maintenance, `forecastSpending`: effective interval × the service's average cost
  here, services never paid for listed as not counted) and "Where the money goes" (`spendingByZone`,
  `spendingByPlace`: garages and fuel stations). The Fuel view adds the consumption line (`fuelTrend`) and fuel spent by month (`monthlyActivity`; the price line went: it is mostly the Settings price). Mobile Activity draws visits 20 at a time as the page scrolls near its end.
  A garage overview (mobile `app/garage-overview.tsx` from the home header's chart icon; desktop
  `/garage-overview` from Vehicles → Overview): this year in all, month by month for the garage, by vehicle with
  cost per 1,000 km (`summariseGarage`), and one "Coming up" list across vehicles (`garageTimeline`, due items
  from `logSummaries`). Odometer points below the starting odometer are typos and ignored. Charts: the accent,
  a second series in the accent at 40%.
- Service types load in four queries (`listServiceTypes`: types, fields, resets, suggestions), not 1 + 3 per type.
- Due state: the engine's `message` says when, `STATUS_LABEL` / `summariseStatuses` (core
  `maintenance/status.ts`) say which bucket (Overdue, Due soon, On track). A status dot in the status colour
  is the signature, used wherever something is due.
- Dates: `formatISO` / `todayISO` / `parseISO` / `daysBetweenISO` from core (`dates.ts`). Never
  `toISOString()` or `new Date("YYYY-MM-DD")` for a calendar date (UTC off-by-one).
- Words: "service type" (not category), "visit" (one garage visit) and "log" (one service in it), "odometer",
  "Total spent" (maintenance only; fuel is "Fuel spent"), "fill-up", "Full tank", "Partial fill", "Missed a fill-up
  before this one", "Average consumption" / "Last consumption", "part of the vehicle" (what service types are grouped by; the outline's parts), "Vehicle outline". Sentence case everywhere, no jargon (telemetry, fleet), no exclamation marks, short UI strings
  end without a period. Nav: Vehicles, Service types, Settings. Settings groups: Sync, Preferences, Appearance,
  Data and backup, Danger zone (mobile: the Settings tab is one row per group saying where it stands, a sync problem
  included, each opening `app/settings/[group].tsx`; the groups' code is `components/SettingsGroup.tsx`).
- Appearance: mode (system, light, dark), accent and vehicle outline colour (Neutral = text colour, Accent) are
  chosen per device. Desktop keeps them in localStorage (applied before first paint as `data-accent` /
  `data-outline` → `--outline`), mobile in app_settings (`appearance.*`, `APPEARANCE_SETTING_KEYS`). "Loop the
  garage deck" is phone-only (the desktop deck is a grid). Syncing the accent between devices would mean a new
  synced preference (core types, backup schema, sync upgrade).
- Type: five styles and nothing else (core `TYPE`, `theme.ts`): title 20/600 (screen and card titles, big figures),
  heading 17/600 (section headings, a row's name), body 15/400 (values, list text, inputs; buttons, tabs and chips at
  500), caption 13/400 in textSecondary (the explanation under something), label 12/500 in textMuted (field labels,
  units, metadata, quiet group headers). Semi-bold only where the eye should land first. Labels sit above their
  values; a row reads name, then what it means, then its details on one line. Mobile spreads `TEXT.<style>`
  (`src/theme.ts`); desktop's Tailwind sizes are the styles (`index.css` @theme: xs label, sm caption, base body,
  lg heading, xl/2xl title; captions `text-foreground-secondary`). `test/type.test.ts` fails on a size off the scale.
  Tabular figures for numbers. Touch targets 48dp on mobile.
- Motion (same feel on both apps): springs are described as Apple does (WWDC23: duration and bounce; mobile
  `appleSpring` in `src/motion.ts`, desktop motion `visualDuration`/`bounce`); list rows glide on the smooth spring
  (bounce 0). Every mobile scroll view and list sets `overScrollMode="never"` (RN 0.88's Android fling clamps an
  overshoot at the bottom but not the top, leaving the content a few pixels low until the next touch). Pressed things give under the finger (shrink fast to 0.95, spring back) and
  everything is interruptible; things arrive on a decelerating curve and leave faster on an accelerating one;
  pop-ups grow from their trigger; list rows fade in/out while the others glide; tab content fades in; nothing
  moves under reduce motion. Mobile: `src/motion.ts` (springs, durations, row animations), `components/Tap.tsx`
  (use it, not TouchableOpacity; 50 ms press delay like iOS scroll views), `components/BottomSheet.tsx` (every
  sheet: backdrop fades, sheet springs up, drag the handle/title down or flick to dismiss), `SegmentedTabs`
  (tabs and small pickers: a pill whose leading edge springs ahead of the trailing one), `Toggle` (every on/off
  switch: spring thumb that stretches while held; never React Native's Switch), `Skeleton`/`ScreenSkeleton` while a
  screen loads, `SyncIndicator` ("Syncing" beside the app name while syncing or refetching, after 300 ms), Reanimated layout animations in `<LayoutAnimationConfig skipEntering>`. Haptics (`src/haptics.ts`,
  expo-haptics, a no-op on builds without it): selection when something settles or is picked, success on a
  save, warning on a delete; mutation hooks in `useDatabase.ts` own the save/delete ones. Figures roll digit by
  digit (`RollingNumber`, both apps): only the digits that change, the rightmost first and 100 ms apart (core
  `rollDelays`; only the numbers lined up from the right, core `splitFigure`; a new leading digit drops in from above and one that goes slides down, fades and folds its width, each on its turn in the cascade, never spinning from 0), plain text at rest; a `delay` staggers a panel's figures top to bottom without waiting (the year in review: the two totals, then each row 120 ms later), and only once the figure is in view (mobile: its screen focused, 400 ms after
  it returns; desktop: in the viewport). A wrong entry shakes its field once with the
  reason under it and a warning tick, never a pop-up (mobile `components/FieldError.tsx` `useFieldErrors`, which also
  scrolls to the first wrong field and maps core ValidationErrors by field name, falling back to an Alert for a field
  without a slot; desktop `lib/shake.ts` on `aria-invalid`/destructive fields). A saved visit or fill-up draws a
  tick (circle then tick, about 470 ms: `SuccessTick` host, mobile `_layout.tsx`, desktop `main.tsx`); starring
  bursts six dots. Pull to refresh is sync on the garage and vehicle screens (`usePullToSync`; the platform's own
  pull feel); its spinner only acknowledges the pull (600 ms), the Syncing indicator shows the rest. Arrange: drag a row by its handle (lifts to 105%, others make room in 200 ms; core `moveInGarageTo`,
  saved once on drop; mobile PanResponder with scroll locked, desktop motion `Reorder`), the arrows stay. Desktop: motion curves
  and pop-up/sheet timing in `index.css` (`--motion-*`, not Tailwind's `--ease-*`), buttons press to 0.95,
  `lib/motion.ts` `rowMotion` for list rows, `MotionConfig reducedMotion="user"` in main.tsx; the switch springs
  and stretches (`ui/switch.tsx`), settings pickers slide (`PillSelector`, motion `layoutId`), `SyncIndicator` in
  the sidebar.
- Every service in a visit has a type (both apps; "Pick a service type" otherwise). A new one starts on the
  built-in General Repairs (slug `general-repairs`, no interval; core `defaultServiceTypeId`, "" when deleted),
  and an old service saved without a type gets it when edited. Custom field values read through core
  `formatFieldValue` (Yes/No, dates, units). Day counts carry separators ("1,456 days").
- Service types: pickers and the Service types tab search a name or a part of the vehicle (core
  `searchServiceTypes`: a part that matches keeps all its types; desktop `ServiceTypePicker`, mobile `PickerField`).
  The tab groups by part, parts fold away (not while searching), one compact row each with core
  `serviceTypeSummary` ("Every 10,000 km or 365 days · 2 fields").
- Fuel types (core `fuel/types.ts`): Unleaded, Premium unleaded, Diesel, Premium diesel (Gasoil 50), LPG;
  `vehicles.fuel_type` (v11) NULL counts as Unleaded (`vehicleFuelType`), forms send it only when picked. The price
  per litre is one per fuel type for all vehicles (synced preference rows `fuel_price.<type>`, falling back to the
  old single `fuel_price` row), set in Settings → Preferences → Fuel prices or remembered from a fill-up. While
  that old row holds a price, Fuel prices shows it as "Old price" to correct or clear (`getOldFuelPrice` /
  `setOldFuelPrice`; cleared is an empty value), since every type without its own still starts from it.
- Garages and fuel stations: type a new one or pick one used before (`PlaceField` on both apps, chips from core
  `getPlaces` + `matchPlaces`, most used first).
- Deck card (mobile `GarageCard`, memoised): name and star; the outline (parts tappable); one status line; up to
  three figures chosen per device in Settings → Appearance → "Figures on the deck" (the Odometer one opens a quick odometer update: `vehicle/[id]/odometer?quick=1`, field focused, back to the deck on save) (core `deck-figures.ts`:
  Odometer, Next service, Spent, Last service, Consumption, Fuel, Pace; default the first three; app_settings
  `appearance.deck_figures`, "" = none); then three categories Due / Parts / Visits (`SegmentedTabs`), one open
  at a time, every row with a chevron because every row opens something; a card that leaves the middle goes back to Due, every copy of it (`resetDeckCardTabs`). The name (a button beside the star) and a
  round arrow floating at the card's bottom right (no band of its own; the content ends above it) open the vehicle. Down to the tabs the card stays put and only what is under them scrolls, unless that leaves under 180 px (then the whole card scrolls). The other vehicles row keeps its space when empty, so the deck's height (and every card) never changes on a star. Card categories fade with an opacity spring
  (`FadeOnChange`), not a Reanimated entering animation: those stayed invisible on a card rebuilt inside the deck
  list. Deck cells are keyed by vehicle and copy, and only the middle round's copies plus one card each side
  are drawn; another copy is drawn once the card in view comes next to it, then kept (`near`; on Android every SVG is
  rendered into a bitmap on the main thread, so a card is costly). A star so draws one card, and the list builds three cards first and the rest two at a time.
  When the deck changes the list moves in a layout effect, in the same frame (a frame later it showed a shrunk card, then jumped). Every icon is an SVG path (`Icon` in `components/Controls.tsx`), no
  native symbol views outside the tab bar: one per row made long lists stall on Android. The vehicle page shows the outline small beside the name (`MiniOutline`):
  opened from the card, it starts at the card outline's measured spot and size (`src/outlineFlight.ts`), fully
  opaque, and glides into the corner on the smooth spring; the page itself has no push animation and its data
  comes from the garage's list at once (`useVehicle` initialData), so there is no empty frame. Tapping it opens
  it large (`OutlineSheet`), parts tappable. The deck always keeps the dots row, so the card's height doesn't
  change when a second vehicle is starred.
  Looping: the deck three times over, every copy built once, moved back to the middle copy after each swipe
  settles (`recenter`); cells are memoised (`DeckCell`) so a swipe redraws no card.
- Garage deck (mobile home): the starred vehicles (`is_favorite` true, and only those) are big swipeable cards, the
  rest sit behind one row above them, Add visit is a bar at the bottom for the card in view. A star (`StarButton`,
  both apps; `useSetFavorite` updates the list before the write) stars or unstars from the deck card, the other
  vehicles list and, when nothing is starred, the "Star a vehicle" card (mobile `StarPrompt`, desktop a hint). A
  vehicle created while nothing is starred is starred by core `createVehicle`. The deck loops by default
  (`appearance.loop_deck` "0" = off); with several cards the one in view is centred and a swipe that comes to
  rest between cards glides to the nearest one (`settle` in the garage screen). Card widths, gap and padding are whole pixels (Android truncates `snapToInterval` to whole pixels, so fractional widths drifted off-centre card by card); looping cards ease by their place in one round (`Animated.modulo`), so moving back to the middle copy changes nothing drawn. When the deck changes (a star,
  a sync) the vehicle in view stays in view, by id, and the list is scrolled there (else the card now at its
  place), so the Add visit bar always names the card shown. Starring plays the burst from the tap and saves
  about 380 ms later (a starred row leaves the other vehicles list at once, fading and folding its height away so the rows below and the sheet edge follow; no layout transitions inside a Modal, they start from the wrong place on Android). Unstarring the card in view: the deck slides
  24 px left and fades (180 ms, accelerating), the change is saved, then it slides in from the right and fades
  up (320 ms, decelerating); `beforeUnstar` on StarButton. (LayoutAnimation can't do it: the list's cells change
  in a later commit than the one it is set for.) There is no deck switch in the
  vehicle forms (the star replaced it). Desktop deck cards pin Add visit to the bottom so side-by-side cards align. `vehicles.body_type` (a string; unknown kinds pass through) picks the
  outline from `packages/core/src/vehicles/silhouettes.ts` (data both apps can render); `is_favorite` NULL means
  unset: not on the deck, identically on every device (`vehicles/garage.ts`). Service types sit in a part of the vehicle
  (`maintenance/zones.ts`): `service_types.zone` (v9, a string, NULL = unset → built-in slug's part, else "other";
  forms send it only when the user picks one), resolved by `serviceTypeZone`; lists and pickers group by it
  (`groupServiceTypes`) and the outline marks it. Outline colour is one token (`outline` in
  `apps/mobile/src/theme.ts`, `--outline` on desktop). With "Loop the garage deck" the deck is repeated
  (`LOOP_ROUNDS`) and opened in the middle. With two or more cards (looping or not) they scale and fade near the
  centre and the dots follow the finger (off under reduce motion); each card crossing the middle ticks.
- Geist on both apps, bundled: desktop @fontsource-variable/geist, mobile @expo-google-fonts/geist (400/500/600
  files, `apps/mobile/src/fonts.ts`). Mobile text goes through Themed `Text`/`TextInput`, which turn the weight into
  the family (no `fontWeight` left); navigation uses `font()` / the theme's `fonts`. Why: on the user's Android phone
  semi-bold labels lost their end ("Delet") and centred text sat left, i.e. measured narrower than drawn. Known
  causes it targets: OEM system fonts + weight, a Fabric measure paint left on an icon font (react/react-native
  #57950), dropped variation axes (fixed in RN 0.88.1). Not yet confirmed on the phone.
- Garage order: synced preference `garage_order` (JSON list of vehicle ids; `getGarageOrder`/`setGarageOrder`,
  no migration: older apps keep and pass on the row). `splitGarage(vehicles, order)` only sorts the deck and the
  list; favourites still decide the deck. Arranged on mobile (Arrange garage screen) and desktop (Arrange sheet).
  Not in backups (no preference is).

## Schema and sync compatibility (published app: devices run different versions)

Every migration declares `compat` in `packages/core/src/db/migrations.ts`: "additive" (a nullable column, a new
table; older apps keep syncing) or "breaking" (rename, removal, changed meaning; older apps stop and are told to
update). When unsure: breaking. Rules that make additive changes safe, all covered by `test/sync-compat.test.ts`:

- Sync files carry `schema_version` (the writer) and `min_reader` (the newest breaking migration). A reader older
  than `min_reader` skips that device's files, keeps syncing the rest, still pushes, and reports `blocked`.
- A table the app doesn't know is skipped; after any schema upgrade `openRepository` forgets `sync.seen`, so the next
  sync re-reads every remote file and picks up the rows it skipped. That is what makes a new table additive.
- A column the app doesn't know is kept in `sync_extra` and sent back with the row, so a device that is behind
  never strips what one that is ahead wrote; `adoptExtras` (run on open) moves it into the column after an update.
- Copies of one row that carry different columns are combined (newer wins per column it carries), not picked between.
- Writers validate strictly, readers accept anything: enum-like columns are strings, unknown values pass through.
- A new column is NULL until a user sets it and the migration writes no rows; "unset" must resolve the same on
  every device. Updates only touch fields the caller sends.
- `test/fixtures/sync-file-v*.json` are files written by released versions; they must keep applying. Add one when
  you add a migration, and never edit the old ones.
- Never run a build with a newer schema against the real database to "just look": `migrate()` upgrades it in
  place and apps still on the old schema then refuse to open it. Test on a copy.

## Roadmap (agreed target architecture)

Goal: one TS domain core, SQLite on every device, real sync. No separate backend
(decided against a Rust backend: it would duplicate the domain with the Expo app; Rust stays a thin
native layer — SQLite via rusqlite, OAuth loopback, keychain, notifications. Not tauri-plugin-sql:
its connection pool can't keep BEGIN/COMMIT on one connection).

1. DONE — snapshot, CI, crash fixes (restore form field `backup_file`, mobile QueryClient
   order, SQLite `PRAGMA foreign_keys=ON`, VIN-less duplicate skipping, mobile import in one transaction).
2. DONE — monorepo + `@carbaddie/core` (types, `computeUpcomingMaintenance`, `vehicleIdentityKey`, 14 tests).
3. DONE (mobile + core) — sync-ready data model: migration v2 (UUIDv7 ids, HLC `updated_at`,
   tombstones, `device_id`, built-in slugs + UUIDv5, archivable custom fields), versioned migrations,
   zod backup schema. Tested on copies of a fixture DB and the committed desktop DBs. The desktop
   backend was deliberately left on integer ids: step 4 runs the same core migration on its DB.
4. DONE — Python sidecar removed (apps/backend deleted). Desktop and mobile share the core repository;
   desktop migrates its existing DB in place (copy saved first as `car_baddie.before-v<N>-<ts>.db`);
   migration v3 drops `vehicle_definitions`/`alembic_version`; catalog is `apps/desktop/src/data/
   vehicle-catalog.json`, loaded lazily; no DB is bundled. Verified on a copy of the real desktop DB.
5. DONE — sync engine (`packages/core/src/sync/engine.ts`, `files.ts`, `drive.ts`): each
   device writes only its own files to Drive `appDataFolder` (`carbaddie-chg-<device>-<seq>.json`, compacted
   into `carbaddie-snap-<device>-<seq>.json` after 50), merges others' rows by last-writer-wins on the HLC.
   Same live VIN → merged into the smaller id (`vehicles.merged_into`, migration v4; children moved); same
   service type / active field name → larger id renamed "Name (2)"; children of deleted parents tombstoned.
   Files from a newer schema are refused. Sync state is in app_settings (`sync.*`). Desktop: PKCE + `state`
   loopback sign-in, refresh token in the OS keychain (`src-tauri/src/secrets.rs`, keyring crate),
   `useAutoSync` (start, 5 min, focus, after edits); Google scopes are appdata + email only (the old visible
   `carbaddie_backup.json` and its drive.file scope are gone on both apps); set `VITE_GOOGLE_CLIENT_SECRET` if the Desktop OAuth
   client demands its (non-confidential) secret. Verified on a copy of the real desktop DB vs a fresh device.
   Mobile (Android only): native account picker via @react-native-google-signin (no Firebase, so no
   config plugin; Play services refreshes tokens, nothing stored), `expo-dev-client`; needs an EAS
   development build, not Expo Go. Its Android OAuth client must be in the same Cloud project as the
   desktop client (appDataFolder is per project). Mobile code is typechecked and bundles; untested on a phone.
6. Domain upgrades, one at a time:
   a. DONE — money as integer cents with one synced currency, km canonical with km/mi display
      (migration v5: `maintenance_logs.cost_cents`, `preferences` table; old per-device currency
      symbol / unit settings are adopted once). Verified on a copy of the real DB (costs exact).
   b. DONE — odometer readings (migration v6 `odometer_readings`: synced, moved on VIN merge, in backups);
      `VehicleRead.current_mileage` = max(initial, logs, readings) feeds the engine and every odometer display.
   c. DONE — garage visits: migration v7 `service_events` (date, mileage, shop, notes) + `maintenance_logs.event_id`;
      each item is a log, so the engine is unchanged; logs without event_id are single-item visits.
   d. DONE — reminders (core `maintenance/reminders.ts`, one key per due occurrence, app_settings `reminders.*`):
      desktop tauri-plugin-notification; mobile expo-notifications + 09:00 due-date ones (new EAS build needed).
   e. DONE (core tested; UIs typecheck/build only) — fuel: migration v10 `fuel_entries` (additive; synced, moved on
      VIN merge, cascaded, in backups). Consumption full tank to full tank (core `fuel/consumption.ts`); the pump
      odometer counts in `current_mileage`, the engine and odometer warnings. Desktop: Fuel tab on the vehicle page
      (`components/FuelSection.tsx`); mobile: `vehicle/[id]/fuel` (button under Add visit). Add, edit and delete.
      The form asks for the amount paid and the price per litre (remembered: synced preference row `fuel_price`,
      millionths of the currency per litre, `getFuelPrice`/`setFuelPrice`, first guess the last fill-up's price);
      litres are worked out (`volumeFromCost`) unless typed, which suits fixed-price pumps ("20 dinars of fuel").
   f. DONE (core tested; UIs typecheck/build; seen in the phone web preview: Overview filters, Service types search and folding, inline errors, Arrange drag, Costs; not yet seen: desktop, the tick, the star burst, pull to sync on a device) — fuel types: migration v11
      `vehicles.fuel_type` (additive), per-type prices, year in review, the combined Overview, search by part, the
      Service types tidy-up and the motion pass above.

Versions: both apps share one number (1.3.0: mobile app.json + package.json, versionCode 4; desktop package.json, tauri.conf.json, Cargo.toml); bump them together.

   g. DONE (core tested; seen in the phone web preview; desktop typechecked only) — migration v12, breaking:
      money in thousandths (`maintenance_logs`/`fuel_entries.cost_cents` renamed `cost_milli`, × 10; sync
      upgrades older rows, `sync/upgrade.ts`; backups still write `cost` decimals and fill-ups' `cost_cents`
      beside `cost_milli`), and `service_types.vehicle_kinds` (vehicles/kinds.ts): which kinds of vehicle (car,
      motorbike, snowmobile, from the body type as the outline resolves it) a service type is for; NULL = the
      built-in's (`KINDS_OF_SLUG`) or every kind. `serviceTypesForVehicle` (also in the engine) keeps a type a
      vehicle has logged or given an interval. New built-ins for motorbikes (chain, sprockets, fork oil, valve
      clearance) and snowmobiles (drive belt, chaincase oil, track, ski carbides, clutch). Forms: a "For" list.
      Apps on v11 or older stop syncing (blocked) until they update.

## Known open issues

- A v10 app reads only the old single `fuel_price` row, so a price set on v11 (`fuel_price.<type>`) doesn't reach it;
  v11 still reads the old row as a fallback. Inherent to the rename; it goes away when every device updates.

- A v9 app ignores fill-ups, so its current odometer (and due state) can trail a v10 device's for the same
  vehicle until it updates (inherent to an additive table; it catches up on update).
- No iOS sign-in yet (needs an iOS OAuth client and the plugin's `iosUrlScheme`).
- Visits made by migration v7 (co-performed logs grouped by vehicle+date+mileage) keep the logs'
  `updated_at`, so a grouping only one device could make (it held unsynced logs) stays local until those
  logs are edited.
- The phone needs a new EAS development build for expo-notifications (reminders), expo-haptics and Fuel; step 6
  UIs and the motion work are only typechecked/built, not yet tried on screen. Sheet dragging runs on the JS
  thread (PanResponder; react-native-gesture-handler isn't installed).
- Desktop file access: text files are read and written only in $APPDATA; export, CSV and restore work on the
  file the user picks, which the dialog plugin adds to the fs scope at runtime (not yet tried in a build).
- A device's change file missing from Drive (deleted by hand): other devices stop at the hole and report
  `waiting` ("Some changes from another device are missing on Drive"); the writer sees the hole in its own
  files on its next sync and writes a snapshot that covers it (`engine.ts`, test in sync.test.ts).

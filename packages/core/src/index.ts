// Public API of @carbaddie/core.
//
// The apps import this package as TypeScript source (no build step). Keep source
// files free of runtime imports between each other unless they use an explicit
// `.ts` extension, so the tests can run directly with `node --test`.

export type * from "./types";

export {
  computeUpcomingMaintenance,
  UPCOMING_THRESHOLD_DAYS,
  UPCOMING_THRESHOLD_KM,
} from "./maintenance/upcoming";
export type { ComputeUpcomingMaintenanceInput } from "./maintenance/upcoming";
export {
  computeReminders,
  pickNewReminders,
  reminderNotifications,
  reminderKey,
  collectReminders,
  checkReminders,
  getRemindersEnabled,
  setRemindersEnabled,
  getNotifiedReminderKeys,
  setNotifiedReminderKeys,
  REMINDER_SETTING_KEYS,
} from "./maintenance/reminders";
export type { Reminder, ReminderStatus, ComputeRemindersInput, CheckRemindersOptions } from "./maintenance/reminders";

export { vehicleIdentityKey } from "./vehicles/identity";

export { uuidv7, uuidv5, isUuid, intervalOverrideId, serviceEventId, setRandomSource, ID_NAMESPACES } from "./ids/uuid";
export type { RandomBytes } from "./ids/uuid";

export { HlcClock, formatHlc, parseHlc, tickHlc, receiveHlc } from "./sync/hlc";
export type { Hlc } from "./sync/hlc";
export { runSync, resetSyncState, SYNC_SETTING_KEYS } from "./sync/engine";
export type { SyncOptions, SyncResult } from "./sync/engine";
export { getSyncProblem, SYNC_BLOCKED_TEXT, SYNC_WAITING_TEXT } from "./sync/status";
export type { SyncProblem } from "./sync/status";
export { parseSyncFile, parseSyncFileName, syncFileName, syncFileSchema } from "./sync/files";
export type { SyncFile, SyncFileName, SyncRow } from "./sync/files";
export type { RemoteFile, SyncTransport } from "./sync/transport";
export { createDriveTransport, DriveError, DRIVE_APPDATA_SCOPE } from "./sync/drive";
export type { DriveTransportOptions } from "./sync/drive";
export { SYNCED_TABLE_INFO } from "./sync/tables";

export {
  BUILTIN_SERVICE_TYPES,
  BUILTIN_RESETS,
  BUILTIN_SUGGESTIONS,
  builtinServiceTypeId,
  defaultServiceTypeId,
  DEFAULT_SERVICE_TYPE_SLUG,
  builtinFieldId,
  findBuiltinServiceTypeByName,
  LEGACY_SERVICE_TYPES,
} from "./service-types/builtin";
export type { BuiltinField, BuiltinServiceType } from "./service-types/builtin";

export { backupFileSchema, parseBackup, encodeBackup } from "./backup/format";
export type { BackupFile, EncodeBackupInput } from "./backup/format";

export type { SqlDriver, SqlValue, WriteContext } from "./db/driver";
export { migrate, getSchemaVersion, MIGRATIONS, LATEST_SCHEMA_VERSION } from "./db/migrations";
export { seedBuiltinServiceTypes, SEED_STAMP } from "./db/seed";
export { mergeLegacyServiceTypes } from "./db/legacy";
export { createRepository } from "./db/repository";
export type { Repository, RepositoryOptions } from "./db/repository";
export { openRepository, SYNCED_TABLES } from "./db/open";
export type { OpenedDatabase } from "./db/open";
export { transaction } from "./db/transaction";
export type { SeedOptions } from "./db/seed";

export {
  ValidationError,
  normaliseVin,
  validateVehicle,
  validateServiceType,
  validateIntervalOverride,
  validateMaintenanceLog,
  validateOdometerReading,
  validateFuelEntry,
  validateFuelPrice,
  validateServiceEvent,
  validatePreference,
  validateFieldValues,
  fieldValueProblem,
  formatFieldValue,
  odometerConflict,
  odometerRecords,
  describeOdometerConflict,
  parseWholeNumber,
  vehicleStartDate,
  latestModelYear,
  FIRST_MODEL_YEAR,
  MAX_MILEAGE_KM,
  MAX_FILL_UP_ML,
} from "./validation";
export type { DateContext, VehicleContext } from "./validation";

export {
  KM_PER_MILE,
  DEFAULT_PREFERENCES,
  COMMON_CURRENCIES,
  CURRENCY_BY_SYMBOL,
  toDisplayDistance,
  fromDisplayDistance,
  formatDistance,
  formatMoney,
  formatAmount,
  currencySymbol,
  moneyToInput,
  moneyPlaceholder,
  currencyDecimals,
  MILLI_PER_UNIT,
  parseMoney,
  isCurrencyCode,
  ML_PER_UNIT,
  VOLUME_UNITS,
  VOLUME_LABEL,
  VOLUME_UNIT_NAME,
  CONSUMPTION_LABEL,
  isVolumeUnit,
  defaultVolumeUnit,
  toDisplayVolume,
  formatVolume,
  volumeToInput,
  parseVolume,
  toDisplayConsumption,
  formatConsumption,
  formatUnitPrice,
  parseFuelPrice,
  fuelPriceToInput,
  fuelPriceOf,
  volumeFromCost,
} from "./units";

export { computeFuelStats } from "./fuel/consumption";
export type { FuelFillUp, FuelStats } from "./fuel/consumption";

export { toISO, parseISO, todayISO, addDaysISO, daysBetweenISO, formatISO, formatMonthISO, formatDaysAgo } from "./dates";
export { summariseCosts, groupByMonth, visitMatches } from "./maintenance/costs";
export { matchPlaces } from "./places";
export { summariseYear, changeFromLastYear } from "./maintenance/year";
export type { YearSummary } from "./maintenance/year";
export { overviewRows, OVERVIEW_FILTERS, OVERVIEW_SORTS } from "./maintenance/overview";
export type { OverviewFilter, OverviewSort, OverviewRow } from "./maintenance/overview";
export { FUEL_TYPES, DEFAULT_FUEL_TYPE, isFuelTypeId, vehicleFuelType, fuelTypeLabel } from "./fuel/types";
export type { FuelTypeId } from "./fuel/types";
export type { CostSummary } from "./maintenance/costs";

export { PALETTES, ACCENTS, DEFAULT_ACCENT, APPEARANCE_SETTING_KEYS, TYPE, TYPE_SIZES, isAccentId, isThemeMode, isOutlineColour, accentColor } from "./theme";
export type { Palette, ColorScheme, AccentId, ThemeMode, OutlineColour, TypeRole, TypeStyle } from "./theme";

export { STATUS_LABEL, summariseStatuses } from "./maintenance/status";
export type { DueStatus } from "./maintenance/status";

export { BODY_TYPES, DEFAULT_BODY_TYPE, isBodyTypeId, guessBodyType, drawableBodyType } from "./vehicles/body-types";
export type { BodyTypeId } from "./vehicles/body-types";
export { VEHICLE_KINDS, KINDS_OF_SLUG, isVehicleKind, vehicleKind, parseVehicleKinds, serializeVehicleKinds, serviceTypeKinds, describeVehicleKinds, serviceTypesForVehicle } from "./vehicles/kinds";
export type { VehicleKind, KindVehicle } from "./vehicles/kinds";
export { moveInGarage, moveInGarageTo, splitGarage } from "./vehicles/garage";
export type { Garage } from "./vehicles/garage";
export { ZONE_IDS, ZONE_LABEL, ZONE_OF_SLUG, isZoneId, serviceTypeZone, groupServiceTypes, searchServiceTypes, serviceTypeSummary, zoneStatus, groupByZone } from "./maintenance/zones";
export type { ZoneId, DrawnZoneId, ZoneStatus, ZoneService } from "./maintenance/zones";
export { FRAME, SILHOUETTES, sportSpokes } from "./vehicles/silhouettes";
export type { Hit, Silhouette, SilhouetteZone } from "./vehicles/silhouettes";
export { ROLL_STAGGER_MS, rollDelays, splitFigure } from "./roll";
export {
  lastMonths,
  monthLabel,
  monthlyActivity,
  fuelTrend,
  drivingPace,
  projectDueDates,
  forecastSpending,
  spendingByZone,
  spendingByPlace,
  summariseGarage,
  garageTimeline,
  logSummaries,
  spendingByYear,
} from "./insights";
export type {
  InsightVehicle,
  MonthActivity,
  FuelTrend,
  DrivingPace,
  DueForecast,
  SpendingForecast,
  ZoneSpend,
  ShopSpend,
  GarageVehicleFigures,
  GarageSummary,
  GarageDue,
  YearSpend,
} from "./insights";
export { DECK_FIGURES, DEFAULT_DECK_FIGURES, MAX_DECK_FIGURES, isDeckFigureId, parseDeckFigures, serializeDeckFigures, toggleDeckFigure } from "./vehicles/deck-figures";
export type { DeckFigureId } from "./vehicles/deck-figures";

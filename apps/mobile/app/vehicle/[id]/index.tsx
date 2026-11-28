import { StyleSheet, Pressable, View, Alert, RefreshControl } from "react-native";
import { usePullToSync } from "@/src/hooks/usePullToSync";
import { Tap } from "@/components/Tap";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, { FadeIn, LayoutAnimationConfig } from "react-native-reanimated";
import { PickerField } from "@/components/PickerField";
import { ROW_ENTER, ROW_EXIT, ROW_LAYOUT } from "@/src/motion";
import { SegmentedTabs } from "@/components/SegmentedTabs";
import { YearInReview } from "@/components/YearInReview";
import { RollingNumber } from "@/components/RollingNumber";
import { FilterChips } from "@/components/FilterChips";
import { MiniOutline, OutlineSheet, ServicesSheet, type SheetTarget } from "@/components/Garage";
import { MonthByMonth, PaceAndForecast, SpentByYear, WhereMoneyGoes } from "@/components/Insights";
import { FuelStats } from "@/components/FuelStats";
import { formatISO } from "@/src/dates";
import {
  OVERVIEW_FILTERS,
  OVERVIEW_SORTS,
  STATUS_LABEL,
  computeFuelStats,
  overviewRows,
  type OverviewFilter,
  type OverviewSort,
  drivingPace,
  forecastSpending,
  formatDaysAgo,
  formatFieldValue,
  monthlyActivity,
  projectDueDates,
  spendingByPlace,
  spendingByYear,
  spendingByZone,
  fuelTypeLabel,
  groupByMonth,
  summariseCosts,
  summariseStatuses,
  todayISO,
  vehicleFuelType,
  visitMatches,
} from "@carbaddie/core";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTheme, figures, type Palette, TEXT } from "@/src/theme";
import { Button, Icon, StatusDot } from "@/components/Controls";
import { useVehicle, useServiceTypeSummaries, useServiceTypes, useDeleteVehicle, useVisitsForVehicle } from "@/src/hooks/useDatabase";
import { useUpcomingMaintenance } from "@/src/hooks/useUpcomingMaintenance";
import { ScreenSkeleton } from "@/components/Skeleton";
import { Text, TextInput } from "@/components/Themed";
import { useEffect, useRef, useState, useMemo, type ComponentRef } from "react";
import { useUnits } from "@/src/hooks/useUnits";
import type { ServiceEventRead } from "@/src/types";

/** Activity shows this many visits, and this many more each time the list is scrolled near its end. */
const VISIT_PAGE = 20;

/** The Stats tab's parts. */
const STATS_PARTS = [["summary", "Summary"], ["maintenance", "Maintenance"], ["fuel", "Fuel"], ["pace", "Pace"]] as const;
type StatsPart = (typeof STATS_PARTS)[number][0];

export default function VehicleDetailScreen() {
  // `tab` and `part` open a given place in the page (the fill-up screen's "Fuel stats" comes back here).
  const { id, tab, part } = useLocalSearchParams<{ id: string; tab?: string; part?: string }>();
  const { colors } = useTheme();

  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const { data: vehicle } = useVehicle(id);
  const { data: summaries = [] } = useServiceTypeSummaries(id);
  const { data: allServiceTypes = [] } = useServiceTypes();
  const { data: visits = [] } = useVisitsForVehicle(id);
  const deleteMutation = useDeleteVehicle();
  const units = useUnits();
  const pull = usePullToSync();

  const [activeTab, setActiveTab] = useState<"overview" | "activity" | "stats">("overview");
  const [statsPart, setStatsPart] = useState<StatsPart>("summary");
  useEffect(() => {
    if (tab === "stats") setActiveTab("stats");
    if (part && STATS_PARTS.some(([k]) => k === part)) setStatsPart(part as StatsPart);
  }, [tab, part]);
  const [filter, setFilter] = useState<OverviewFilter>("done");
  // The small outline in the header opens the big one; a part tapped there opens its services.
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [partSheet, setPartSheet] = useState<SheetTarget | null>(null);
  const [sort, setSort] = useState<OverviewSort>("due");
  const [search, setSearch] = useState("");
  const [newestFirst, setNewestFirst] = useState(true);
  // Activity draws its visits a page at a time as the list is scrolled, so a long history stays light.
  const [visitLimit, setVisitLimit] = useState(VISIT_PAGE);
  useEffect(() => setVisitLimit(VISIT_PAGE), [search, newestFirst, activeTab]);
  const scrollRef = useRef<ComponentRef<typeof KeyboardAwareScrollView>>(null);
  const tabsY = useRef(0);
  const costs = useMemo(() => (vehicle ? summariseCosts(vehicle, todayISO()) : null), [vehicle]);

  const upcomingItems = useUpcomingMaintenance({
    vehicle,
    serviceTypeSummaries: summaries,
    allServiceTypes,
  });
  const insights = useMemo(() => {
    if (!vehicle) return null;
    const today = todayISO();
    const pace = drivingPace(vehicle, today);
    const due = projectDueDates(upcomingItems, pace, today);
    return {
      activity: monthlyActivity(vehicle, today),
      pace,
      due,
      forecast: forecastSpending(vehicle, allServiceTypes, due, pace, today),
      zones: spendingByZone(vehicle),
      places: spendingByPlace(visits, vehicle.fuel_entries),
      years: spendingByYear(vehicle, today),
    };
  }, [vehicle, upcomingItems, allServiceTypes, visits]);

  if (!vehicle) {
    return <ScreenSkeleton />;
  }

  const currentMileage = vehicle.current_mileage ?? 0;
  const fuelAverage = computeFuelStats(vehicle.fuel_entries).average_l_per_100km;

  const overdueItems = upcomingItems.filter((i) => i.status === "Overdue");
  const dueSoonItems = upcomingItems.filter((i) => i.status === "Upcoming");

  /** A garage visit; a log recorded on its own is a single-item visit. `full` lists each service. */
  const renderVisit = (visit: ServiceEventRead, full: boolean) => {
    const notes = visit.notes ?? (visit.standalone ? visit.items[0]?.notes : null);
    const showItems = full && visit.items.length > 1;
    return (
      <Tap accessibilityRole="button"
        key={visit.id}
        style={[styles.logCard, { backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => router.push(visit.standalone ? `/vehicle/${id}/edit-log/${visit.id}` : `/vehicle/${id}/edit-visit/${visit.id}`)}
        activeOpacity={0.7}
      >
        <View style={styles.logHeader}>
          <Text style={[styles.logService, { color: colors.text, flex: 1 }]} numberOfLines={full ? undefined : 1}>
            {visit.items.map((item) => item.service_type?.name ?? "Service").join(" + ") || "Service"}
          </Text>
          <Text style={[styles.logCost, { color: colors.primary }]}>{units.money(visit.total_cost_milli)}</Text>
        </View>
        <View style={styles.logMeta}>
          <Text style={[styles.logDetail, { color: colors.textMuted }]}>{formatISO(visit.date)}</Text>
          <Text style={[styles.logDetail, { color: colors.textMuted }]}>{units.distance(visit.mileage)}</Text>
          {visit.shop && <Text style={[styles.logDetail, { color: colors.textMuted }]}>{visit.shop}</Text>}
        </View>
        {notes && (
          <Text style={[styles.logNotes, { color: colors.textSecondary }]} numberOfLines={full ? undefined : 1}>
            {notes}
          </Text>
        )}
        {showItems &&
          visit.items.map((item) => (
            <View key={item.id} style={[styles.itemRow, { borderTopColor: colors.border }]}>
              <View style={styles.logHeader}>
                <Text style={[styles.logDetail, { color: colors.text }]}>{item.service_type?.name ?? "Service"}</Text>
                <Text style={[styles.logDetail, { color: colors.textMuted }]}>{units.money(item.cost_milli)}</Text>
              </View>
              {item.notes && <Text style={[styles.logNotes, { color: colors.textSecondary }]}>{item.notes}</Text>}
            </View>
          ))}
        {full && visit.items.some((item) => item.custom_field_values.length > 0) && (
          <View style={[styles.cfvRow, { borderTopColor: colors.border }]}>
            {visit.items.flatMap((item) =>
              item.custom_field_values.map((cfv) => (
                <Text key={cfv.id} style={[styles.cfvBadge, { color: colors.textMuted }]}>
                  {cfv.custom_field.name}: {formatFieldValue(cfv.custom_field, cfv.value)}
                </Text>
              ))
            )}
          </View>
        )}
      </Tap>
    );
  };

  const handleDelete = () => {
    Alert.alert("Delete vehicle", `Delete "${vehicle.make} ${vehicle.model}"? This cannot be undone.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          deleteMutation.mutate(vehicle.id, { onSuccess: () => router.back() });
        },
      },
    ]);
  };

  return (
    <KeyboardAwareScrollView overScrollMode="never"
      ref={scrollRef}
      scrollEventThrottle={100}
      onScroll={(e) => {
        if (activeTab !== "activity") return;
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        if (contentSize.height - layoutMeasurement.height - contentOffset.y < 800) {
          setVisitLimit((n) => (n < visits.length ? n + VISIT_PAGE : n));
        }
      }}
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.textMuted} colors={[colors.accent]} progressBackgroundColor={colors.card} />}
    >
      {/* Spec header: identity, then the three numbers, then due state */}
      <View style={[styles.header, { backgroundColor: colors.card, borderColor: colors.border, zIndex: 10 }]}>
        <View style={styles.headerTitleRow}>
          <MiniOutline vehicle={vehicle} onPress={() => setOutlineOpen(true)} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerMake, { color: colors.textMuted }]}>{vehicle.make}</Text>
            <Text style={[styles.headerModel, { color: colors.text }]} accessibilityRole="header">{vehicle.model}</Text>
          </View>
          <Button label="Edit details" variant="outline" onPress={() => router.push(`/vehicle/${id}/edit`)} />
        </View>

        <View style={styles.specSubRow}>
          {/* One line of facts in the app font: year, fuel type, VIN, when it was acquired */}
          <Text style={[styles.specBadge, figures, { color: colors.textMuted }]}>
            {[
              vehicle.year ? String(vehicle.year) : null,
              fuelTypeLabel(vehicleFuelType(vehicle)),
              vehicle.vin ? `VIN ${vehicle.vin}` : null,
              vehicle.acquisition_date ? `Acquired ${formatISO(vehicle.acquisition_date)}` : null,
            ].filter(Boolean).join(" · ")}
          </Text>
        </View>

        <View style={[styles.kpiRow, { borderTopColor: colors.border }]}>
          <Pressable
            style={({ pressed }) => [styles.kpi, pressed && { backgroundColor: colors.raised }]}
            onPress={() => router.push(`/vehicle/${id}/odometer`)}
            accessibilityRole="button"
            accessibilityLabel={`Odometer ${units.toDisplay(currentMileage).toLocaleString()} ${units.unit}`}
            accessibilityHint="Opens odometer readings"
          >
            <View style={styles.kpiLabelRow}>
              <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Odometer ({units.unit})</Text>
              <Icon name="chevron" color={colors.textMuted} size={12} />
            </View>
            <RollingNumber text={units.toDisplay(currentMileage).toLocaleString()} style={[styles.kpiValue, figures, { color: colors.text }]} />
          </Pressable>
          <View style={styles.kpi}>
            {/* The currency sits in the label, as the unit does for the odometer, so long amounts fit */}
            <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Total spent ({units.currencySymbol})</Text>
            <RollingNumber text={units.amount(costs!.total_milli)} style={[styles.kpiValue, figures, { color: colors.text }]} />
          </View>
          <View style={styles.kpi}>
            <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Last service</Text>
            <Text style={[styles.kpiValue, figures, { color: colors.text, textAlign: "center" }]} numberOfLines={2}>
              {costs!.days_since_last_service != null ? formatDaysAgo(costs!.days_since_last_service) : "No services yet"}
            </Text>
          </View>
        </View>

        {/* Opens the Overview's Due list */}
        <Pressable
          style={({ pressed }) => [styles.statusRow, { borderTopColor: colors.border }, pressed && { backgroundColor: colors.raised }]}
          onPress={() => {
            setActiveTab("overview");
            setFilter("due");
            scrollRef.current?.scrollTo({ y: Math.max(0, tabsY.current - 8), animated: true });
          }}
          accessibilityRole="button"
          accessibilityLabel={summariseStatuses(upcomingItems)}
          accessibilityHint="Shows what is due"
        >
          <StatusDot status={overdueItems.length > 0 ? "overdue" : dueSoonItems.length > 0 ? "soon" : "ok"} />
          <Text style={[styles.statusText, { color: colors.textSecondary }]}>
            {summariseStatuses(upcomingItems)}
          </Text>
          <Icon name="chevron" color={colors.textMuted} size={14} />
        </Pressable>
      </View>

      <Button label="Add visit" onPress={() => router.push(`/vehicle/${id}/add-log`)} style={styles.primaryAction} />
      <Button
        label={fuelAverage != null ? `Fuel · ${units.consumption(fuelAverage)}` : "Fuel"}
        variant="outline"
        onPress={() => router.push(`/vehicle/${id}/fuel`)}
        style={styles.primaryAction}
      />

      {/* Tab switcher: a pill that slides, then the tab's content fades in */}
      <View onLayout={(e) => { tabsY.current = e.nativeEvent.layout.y; }} />
      <SegmentedTabs
        options={[
          ["overview", "Overview"],
          ["activity", "Activity"],
          ["stats", "Stats"],
        ] as const}
        value={activeTab}
        onChange={setActiveTab}
        style={styles.tabBar}
      />

      <Animated.View key={activeTab} entering={FadeIn.duration(180)}>
      {/* OVERVIEW: every service type that matters to this vehicle, due ones first, filtered and sorted
          the same way as on desktop (core overviewRows) */}
      {activeTab === "overview" && (() => {
        const rows = overviewRows(upcomingItems, summaries, filter, sort);
        return (
          <View style={styles.tabContent}>
            <FilterChips
              options={OVERVIEW_FILTERS.map((f) => [f.id, f.label] as const)}
              value={filter}
              onChange={setFilter}
              label="Show"
              style={{ marginBottom: 4 }}
            />
            <View style={styles.activityTools}>
              <PickerField
                title="Sort by"
                value={sort}
                options={OVERVIEW_SORTS.map((o) => ({ value: o.id, label: o.label }))}
                onChange={(v) => v && setSort(v as OverviewSort)}
                style={{ flex: 1 }}
              />
              <Button label="Intervals" variant="outline" onPress={() => router.push(`/vehicle/${id}/settings`)} />
            </View>
            {rows.length === 0 ? (
              <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                  {filter === "due" ? "Nothing is due" : filter === "done" ? "No service logs yet" : "Nothing to show"}
                </Text>
              </View>
            ) : (
              <LayoutAnimationConfig skipEntering>
                {rows.map((row) => {
                  const due = row.status === "Overdue" || row.status === "Upcoming";
                  const dot = row.status === "Overdue" ? "overdue" : row.status === "Upcoming" ? "soon" : row.status === "OK" ? "ok" : "none";
                  return (
                    // The frame is the row; the press area and "Log this service" sit side by side in it (a button
                    // inside a button is invalid on web).
                    <Animated.View key={row.serviceTypeId} entering={ROW_ENTER} exiting={ROW_EXIT} layout={ROW_LAYOUT}
                      style={[styles.overviewRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
                      <Tap accessibilityRole="button"
                        style={[styles.overviewRowPress, due && { paddingBottom: 10 }]}
                        onPress={() => router.push(`/vehicle/${id}/history/${row.serviceTypeId}`)}
                        accessibilityHint="Opens this service type's logs"
                      >
                        <View style={styles.urgentCardTop}>
                          <StatusDot status={dot} />
                          <Text style={[styles.summaryName, { color: colors.text, flex: 1 }]} numberOfLines={1}>{row.name}</Text>
                          <Text style={[styles.statusBadgeText, { color: row.status === "Overdue" ? colors.danger : row.status === "Upcoming" ? colors.warn : colors.textMuted }]}>
                            {STATUS_LABEL[row.status]}
                          </Text>
                        </View>
                        {/* "Not done yet" and "No interval" already say it; the line under would repeat them */}
                        {row.status !== "NeverDone" && row.status !== "NoInterval" && (
                          <Text style={[styles.urgentMessage, { color: colors.textSecondary, marginBottom: 0 }]}>{row.message}</Text>
                        )}
                        {row.logCount > 0 && (
                          <Text style={[styles.summaryDetail, figures, { color: colors.textMuted, marginTop: 4 }]}>
                            {[
                              row.lastDate ? `Last ${formatISO(row.lastDate)}${row.lastMileage != null ? ` at ${units.distance(row.lastMileage)}` : ""}` : null,
                              `${row.logCount} ${row.logCount === 1 ? "log" : "logs"}`,
                              units.money(row.totalMilli),
                            ].filter(Boolean).join(" · ")}
                          </Text>
                        )}
                      </Tap>
                      {due && (
                        <Button label="Log this service" variant="outline" style={[styles.urgentAction, styles.overviewRowAction]} onPress={() => router.push(`/vehicle/${id}/add-log?serviceTypeId=${encodeURIComponent(row.serviceTypeId)}`)} />
                      )}
                    </Animated.View>
                  );
                })}
              </LayoutAnimationConfig>
            )}
          </View>
        );
      })()}

      {/* TAB 3: ACTIVITY — visits by month, searchable (desktop's Activity tab) */}
      {activeTab === "activity" && (() => {
        const matching = visits.filter((visit) => visitMatches(visit, search));
        const groups = groupByMonth((newestFirst ? matching : [...matching].reverse()).slice(0, visitLimit));
        return (
          <View style={styles.tabContent}>
            <View style={styles.activityTools}>
              <TextInput
                style={[styles.searchInput, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
                value={search}
                onChangeText={setSearch}
                placeholder="Search by service type or notes"
                placeholderTextColor={colors.textMuted}
                accessibilityLabel="Search visits"
              />
              <Button label={newestFirst ? "Newest first" : "Oldest first"} variant="outline" onPress={() => setNewestFirst(!newestFirst)} />
            </View>
            {groups.length === 0 ? (
              <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                  {visits.length === 0 ? "No visits yet" : "No visits match your search"}
                </Text>
              </View>
            ) : (
              <LayoutAnimationConfig skipEntering>
              {groups.map((g) => (
                <Animated.View key={g.month} style={styles.sectionBlock} entering={ROW_ENTER} exiting={ROW_EXIT} layout={ROW_LAYOUT}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.monthTitle, { color: colors.text }]} accessibilityRole="header">{g.month}</Text>
                    <Text style={[styles.logDetail, figures, { color: colors.textMuted }]}>
                      {g.items.length} {g.items.length === 1 ? "visit" : "visits"}
                    </Text>
                  </View>
                  {g.items.map((visit) => (
                    <Animated.View key={visit.id} entering={ROW_ENTER} exiting={ROW_EXIT} layout={ROW_LAYOUT}>
                      {renderVisit(visit, true)}
                    </Animated.View>
                  ))}
                </Animated.View>
              ))}
              </LayoutAnimationConfig>
            )}
          </View>
        );
      })()}

      {/* STATS: what it has cost and how it drives, in four parts (the same figures as desktop's Stats tab:
          core summariseYear, summariseCosts, insights.ts) */}
      {activeTab === "stats" && costs && (() => {
        const top = costs.top_service_types[0]?.total_milli ?? 0;
        const cards: [string, string, string][] = [
          ["Odometer", units.distance(vehicle.current_mileage ?? 0),
            costs.distance_km != null ? `${units.distance(costs.distance_km)} since you got it` : "Starting odometer not set"],
          ["Total spent", units.money(costs.total_milli),
            costs.cost_per_km_milli != null ? units.perThousand(costs.cost_per_km_milli) : `${units.money(costs.this_year_milli)} this year`],
          ["Service logs", String(costs.log_count), `${units.money(costs.average_milli)} on average`],
          ["Last service", costs.days_since_last_service != null ? formatDaysAgo(costs.days_since_last_service) : "No services yet",
            costs.last_service_date ? formatISO(costs.last_service_date) : "No service logs yet"],
        ];
        return (
          <View style={styles.tabContent}>
            <FilterChips options={STATS_PARTS} value={statsPart} onChange={setStatsPart} label="Show" style={{ marginBottom: 12 }} />

            {statsPart === "summary" && (
              <>
                <YearInReview vehicle={vehicle} />
                {insights && <MonthByMonth activity={insights.activity} units={units} />}
                {insights && <WhereMoneyGoes zones={insights.zones} garages={insights.places.garages} stations={insights.places.stations} units={units} />}
              </>
            )}

            {statsPart === "maintenance" && (
              <>
                <View style={styles.costGrid}>
                  {cards.map(([label, value, hint]) => (
                    <View key={label} style={[styles.costCard, { backgroundColor: colors.card, borderColor: colors.border }]} accessible>
                      <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>{label}</Text>
                      <RollingNumber text={value} style={[styles.kpiValue, figures, { color: colors.text }]} />
                      <Text style={[styles.logDetail, figures, { color: colors.textMuted }]}>{hint}</Text>
                    </View>
                  ))}
                </View>
                {costs.log_count === 0 ? (
                  <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No service logs yet</Text>
                  </View>
                ) : (
                  <>
                    {insights && <SpentByYear years={insights.years} units={units} />}
                    <View style={[styles.costPanel, { backgroundColor: colors.card, borderColor: colors.border }]}>
                      <View style={styles.sectionHeaderRow}>
                        <Text style={[styles.monthTitle, { color: colors.text }]}>Spent by service type</Text>
                        <Text style={[styles.logDetail, figures, { color: colors.textMuted }]}>Top {costs.top_service_types.length}</Text>
                      </View>
                      {costs.top_service_types.length === 0 ? (
                        <Text style={[styles.logDetail, { color: colors.textMuted }]}>No costs recorded yet</Text>
                      ) : (
                        costs.top_service_types.map((t) => (
                          <View key={t.service_type_id} style={styles.barRow} accessible>
                            <View style={styles.logHeader}>
                              <Text style={[styles.logDetail, { color: colors.text, flex: 1 }]} numberOfLines={1}>{t.name}</Text>
                              <Text style={[styles.logDetail, figures, { color: colors.text }]}>{units.money(t.total_milli)}</Text>
                            </View>
                            <View style={[styles.barTrack, { backgroundColor: colors.raised }]}>
                              <View style={[styles.barFill, { width: `${(t.total_milli / top) * 100}%`, backgroundColor: colors.accent }]} />
                            </View>
                            <Text style={[styles.logDetail, { color: colors.textMuted }]}>{t.log_count} {t.log_count === 1 ? "log" : "logs"}</Text>
                          </View>
                        ))
                      )}
                    </View>
                  </>
                )}
              </>
            )}

            {statsPart === "fuel" && (
              vehicle.fuel_entries.length === 0 ? (
                <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No fill-ups yet</Text>
                </View>
              ) : (
                <FuelStats vehicle={vehicle} />
              )
            )}

            {statsPart === "pace" && insights && (
              <PaceAndForecast pace={insights.pace} activity={insights.activity} due={insights.due} forecast={insights.forecast} units={units} />
            )}
          </View>
        );
      })()}

      </Animated.View>

      <OutlineSheet
        vehicle={vehicle}
        visible={outlineOpen}
        onClose={() => setOutlineOpen(false)}
        onZone={(zone) => {
          setOutlineOpen(false);
          setTimeout(() => setPartSheet({ vehicle, zone }), 250);
        }}
      />
      <ServicesSheet target={partSheet} onClose={() => setPartSheet(null)} />

      {/* Danger Zone */}
      <Tap accessibilityRole="button" style={styles.deleteBtn} onPress={handleDelete} activeOpacity={0.8}>
        <Text style={styles.deleteBtnText}>Delete vehicle</Text>
      </Tap>
    </KeyboardAwareScrollView>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 50 },
  header: { borderRadius: 16, borderWidth: 1, padding: 18, marginBottom: 14 },
  headerTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  headerMake: { ...TEXT.label },
  headerModel: { ...TEXT.title, marginTop: 2 },
  specSubRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  specBadge: { ...TEXT.label },
  kpiRow: { flexDirection: "row", borderTopWidth: 1, marginTop: 14, paddingTop: 14 },
  kpi: { flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: 8 },
  // Three figures share the row, so heading size: title size would collide on a narrow phone.
  kpiValue: { ...TEXT.heading },
  kpiLabelRow: { flexDirection: "row", alignItems: "center", gap: 2, marginBottom: 2 },
  kpiLabel: { ...TEXT.label, marginBottom: 2 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, marginTop: 12, paddingTop: 12, minHeight: 48 },
  statusText: { ...TEXT.caption, flex: 1 },
  primaryAction: { marginBottom: 16 },
  urgentAction: { alignSelf: "flex-end" },
  tabBar: { marginBottom: 16 },
  tabContent: { marginBottom: 20 },
  sectionBlock: { marginBottom: 18 },
  sectionHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  sectionTitle: { ...TEXT.heading, marginBottom: 10 },
  seeAllText: { ...TEXT.label },
  urgentCard: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 10 },
  urgentCardTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  urgentName: { ...TEXT.heading, flex: 1 },
  statusBadgeText: { ...TEXT.label },
  urgentMessage: { ...TEXT.caption, marginTop: 4, marginBottom: 10 },
  urgentActionRow: { flexDirection: "row", justifyContent: "flex-end" },
  emptyCard: { borderRadius: 12, borderWidth: 1, padding: 20, alignItems: "center" },
  emptyText: { ...TEXT.caption },
  summaryCard: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 8 },
  overviewRow: { borderRadius: 12, borderWidth: 1, marginBottom: 8, overflow: "hidden" },
  overviewRowPress: { padding: 14 },
  overviewRowAction: { marginRight: 14, marginBottom: 14 },
  summaryTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  summaryName: { ...TEXT.heading },
  summaryTotal: { ...TEXT.body },
  summaryDetail: { ...TEXT.label },
  logCard: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 8 },
  logHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  logService: { ...TEXT.heading },
  logCost: { ...TEXT.body },
  logMeta: { flexDirection: "row", gap: 12, marginTop: 4 },
  logDetail: { ...TEXT.label },
  logNotes: { ...TEXT.caption, marginTop: 4 },
  itemRow: { borderTopWidth: 1, marginTop: 8, paddingTop: 6 },
  cfvRow: { borderTopWidth: 1, marginTop: 8, paddingTop: 6, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cfvBadge: { ...TEXT.label },
  activityTools: { flexDirection: "row", gap: 8, alignItems: "center", marginBottom: 14 },
  searchInput: { ...TEXT.input, flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, },
  monthTitle: { ...TEXT.heading },
  costGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 12 },
  costCard: { flexBasis: "47%", flexGrow: 1, borderRadius: 12, borderWidth: 1, padding: 12, gap: 2 },
  costPanel: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 12 },
  barRow: { marginTop: 10, gap: 4 },
  barTrack: { height: 6, borderRadius: 3, overflow: "hidden" },
  barFill: { height: 6, borderRadius: 3 },
  deleteBtn: { marginTop: 10, minHeight: 48, borderRadius: 12, justifyContent: "center", alignItems: "center", backgroundColor: colors.danger },
  deleteBtnText: { ...TEXT.button, color: colors.background, },
});

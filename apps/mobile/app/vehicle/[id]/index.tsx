import { StyleSheet, Pressable, View, Alert, RefreshControl } from "react-native";
import { usePullToSync } from "@/src/hooks/usePullToSync";
import { Tap } from "@/components/Tap";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Svg, { Polyline } from "react-native-svg";
import Animated, { FadeIn, LayoutAnimationConfig } from "react-native-reanimated";
import { PickerField } from "@/components/PickerField";
import { ROW_ENTER, ROW_EXIT, ROW_LAYOUT } from "@/src/motion";
import { SegmentedTabs } from "@/components/SegmentedTabs";
import { YearInReview } from "@/components/YearInReview";
import { RollingNumber } from "@/components/RollingNumber";
import { formatISO } from "@/src/dates";
import {
  OVERVIEW_FILTERS,
  OVERVIEW_SORTS,
  STATUS_LABEL,
  computeFuelStats,
  overviewRows,
  type OverviewFilter,
  type OverviewSort,
  formatDaysAgo,
  groupByMonth,
  summariseCosts,
  summariseStatuses,
  todayISO,
  visitMatches,
} from "@carbaddie/core";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTheme, figures, type Palette } from "@/src/theme";
import { Button, Icon, StatusDot } from "@/components/Controls";
import { useVehicle, useServiceTypeSummaries, useServiceTypes, useDeleteVehicle, useVisitsForVehicle } from "@/src/hooks/useDatabase";
import { useUpcomingMaintenance } from "@/src/hooks/useUpcomingMaintenance";
import { ScreenSkeleton } from "@/components/Skeleton";
import { Text, TextInput } from "@/components/Themed";
import { useState, useMemo } from "react";
import { useUnits } from "@/src/hooks/useUnits";
import type { ServiceEventRead } from "@/src/types";

export default function VehicleDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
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

  const [activeTab, setActiveTab] = useState<"overview" | "activity" | "costs">("overview");
  const [filter, setFilter] = useState<OverviewFilter>("done");
  const [sort, setSort] = useState<OverviewSort>("due");
  const [search, setSearch] = useState("");
  const [newestFirst, setNewestFirst] = useState(true);
  const costs = useMemo(() => (vehicle ? summariseCosts(vehicle, todayISO()) : null), [vehicle]);

  const upcomingItems = useUpcomingMaintenance({
    vehicle,
    serviceTypeSummaries: summaries,
    allServiceTypes,
  });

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
          <Text style={[styles.logCost, { color: colors.primary }]}>{units.money(visit.total_cost_cents)}</Text>
        </View>
        <View style={styles.logMeta}>
          <Text style={[styles.logDetail, { color: colors.textSecondary }]}>{formatISO(visit.date)}</Text>
          <Text style={[styles.logDetail, { color: colors.textSecondary }]}>{units.distance(visit.mileage)}</Text>
          {visit.shop && <Text style={[styles.logDetail, { color: colors.textSecondary }]}>{visit.shop}</Text>}
        </View>
        {notes && (
          <Text style={[styles.logNotes, { color: colors.textMuted }]} numberOfLines={full ? undefined : 1}>
            {notes}
          </Text>
        )}
        {showItems &&
          visit.items.map((item) => (
            <View key={item.id} style={[styles.itemRow, { borderTopColor: colors.border }]}>
              <View style={styles.logHeader}>
                <Text style={[styles.logDetail, { color: colors.text }]}>{item.service_type?.name ?? "Service"}</Text>
                <Text style={[styles.logDetail, { color: colors.textSecondary }]}>{units.money(item.cost_cents)}</Text>
              </View>
              {item.notes && <Text style={[styles.logNotes, { color: colors.textMuted }]}>{item.notes}</Text>}
            </View>
          ))}
        {full && visit.items.some((item) => item.custom_field_values.length > 0) && (
          <View style={[styles.cfvRow, { borderTopColor: colors.border }]}>
            {visit.items.flatMap((item) =>
              item.custom_field_values.map((cfv) => (
                <Text key={cfv.id} style={[styles.cfvBadge, { color: colors.textSecondary }]}>
                  {cfv.custom_field.name}: {cfv.value} {cfv.custom_field.unit ?? ""}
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
    <KeyboardAwareScrollView
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.textMuted} colors={[colors.accent]} progressBackgroundColor={colors.card} />}
    >
      {/* Spec header: identity, then the three numbers, then due state */}
      <View style={[styles.header, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.headerTitleRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerMake, { color: colors.textSecondary }]}>{vehicle.make}</Text>
            <Text style={[styles.headerModel, { color: colors.text }]} accessibilityRole="header">{vehicle.model}</Text>
          </View>
          <Button label="Edit details" variant="outline" onPress={() => router.push(`/vehicle/${id}/edit`)} />
        </View>

        <View style={styles.specSubRow}>
          {vehicle.year && <Text style={[styles.specBadge, { color: colors.textSecondary }]}>{vehicle.year}</Text>}
          {vehicle.vin && <Text style={[styles.headerVin, { color: colors.textMuted }]}>VIN {vehicle.vin}</Text>}
          {vehicle.acquisition_date && <Text style={[styles.headerVin, { color: colors.textMuted }]}>Acquired {formatISO(vehicle.acquisition_date)}</Text>}
        </View>

        <View style={[styles.kpiRow, { borderTopColor: colors.border }]}>
          <Pressable
            style={({ pressed }) => [styles.kpi, pressed && { backgroundColor: colors.raised }]}
            onPress={() => router.push(`/vehicle/${id}/odometer`)}
            accessibilityRole="button"
            accessibilityLabel={`Odometer ${units.toDisplay(currentMileage).toLocaleString()} ${units.unit}`}
            accessibilityHint="Opens odometer readings"
          >
            <RollingNumber text={units.toDisplay(currentMileage).toLocaleString()} style={[styles.kpiValue, figures, { color: colors.text }]} />
            <View style={styles.kpiLabelRow}>
              <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Odometer ({units.unit})</Text>
              <Icon name="chevron" color={colors.textMuted} size={12} />
            </View>
          </Pressable>
          <View style={styles.kpi}>
            <RollingNumber text={units.money(costs!.total_cents)} style={[styles.kpiValue, figures, { color: colors.text }]} />
            <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Total spent</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={[styles.kpiValue, figures, { color: colors.text, textAlign: "center" }]} numberOfLines={2}>
              {costs!.days_since_last_service != null ? formatDaysAgo(costs!.days_since_last_service) : "No services yet"}
            </Text>
            <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Last service</Text>
          </View>
        </View>

        <View style={[styles.statusRow, { borderTopColor: colors.border }]} accessible>
          <StatusDot status={overdueItems.length > 0 ? "overdue" : dueSoonItems.length > 0 ? "soon" : "ok"} />
          <Text style={[styles.statusText, { color: colors.textSecondary }]}>
            {summariseStatuses(upcomingItems)}
          </Text>
        </View>
      </View>

      <Button label="Add visit" onPress={() => router.push(`/vehicle/${id}/add-log`)} style={styles.primaryAction} />
      <Button
        label={fuelAverage != null ? `Fuel · ${units.consumption(fuelAverage)}` : "Fuel"}
        variant="outline"
        onPress={() => router.push(`/vehicle/${id}/fuel`)}
        style={styles.primaryAction}
      />

      {/* Tab switcher: a pill that slides, then the tab's content fades in */}
      <SegmentedTabs
        options={[
          ["overview", "Overview"],
          ["activity", "Activity"],
          ["costs", "Costs"],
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
            <SegmentedTabs
              options={OVERVIEW_FILTERS.map((f) => [f.id, f.label] as const)}
              value={filter}
              onChange={setFilter}
              role="radiogroup"
              label="Show"
              style={{ marginBottom: 8 }}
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
                        {/* "Not done yet" already says it; the engine's long line would repeat on every such row */}
                        {row.status !== "NeverDone" && (
                          <Text style={[styles.urgentMessage, { color: colors.textSecondary, marginBottom: 0 }]}>{row.message}</Text>
                        )}
                        {row.logCount > 0 && (
                          <View style={styles.summaryMetaRow}>
                            <Text style={[styles.summaryDetail, figures, { color: colors.textMuted }]}>
                              {row.logCount} {row.logCount === 1 ? "log" : "logs"} · {units.money(row.totalCents)}
                            </Text>
                            {row.lastDate && (
                              <Text style={[styles.summaryDetail, figures, { color: colors.textMuted }]}>
                                Last {formatISO(row.lastDate)}{row.lastMileage != null ? ` · ${units.distance(row.lastMileage)}` : ""}
                              </Text>
                            )}
                          </View>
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
        const groups = groupByMonth(newestFirst ? matching : [...matching].reverse());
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

      {/* TAB 4: COSTS — the same figures as desktop's Costs tab (core summariseCosts) */}
      {activeTab === "costs" && costs && (() => {
        const top = costs.top_service_types[0]?.total_cents ?? 0;
        const points = costs.cumulative;
        const max = points[points.length - 1]?.cumulative_cents ?? 0;
        const line = points.length > 1 && max > 0
          ? points.map((p, i) => `${(i / (points.length - 1)) * 300},${100 - (p.cumulative_cents / max) * 96 - 2}`).join(" ")
          : null;
        const cards: [string, string, string][] = [
          ["Odometer", units.distance(vehicle.current_mileage ?? 0),
            costs.distance_km != null ? `${units.distance(costs.distance_km)} since you got it` : "Starting odometer not set"],
          ["Total spent", units.money(costs.total_cents),
            costs.cost_per_km_cents != null ? units.perThousand(costs.cost_per_km_cents) : `${units.money(costs.this_year_cents)} this year`],
          ["Service logs", String(costs.log_count), `${units.money(costs.average_cents)} on average`],
          ["Last service", costs.days_since_last_service != null ? formatDaysAgo(costs.days_since_last_service) : "No services yet",
            costs.last_service_date ? formatISO(costs.last_service_date) : "No service logs yet"],
        ];
        return (
          <View style={styles.tabContent}>
            <YearInReview vehicle={vehicle} />
            <View style={styles.costGrid}>
              {cards.map(([label, value, hint]) => (
                <View key={label} style={[styles.costCard, { backgroundColor: colors.card, borderColor: colors.border }]} accessible>
                  <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>{label}</Text>
                  <RollingNumber text={value} style={[styles.kpiValue, figures, { color: colors.text }]} />
                  <Text style={[styles.logDetail, figures, { color: colors.textSecondary }]}>{hint}</Text>
                </View>
              ))}
            </View>
            {costs.log_count > 0 && (
              <>
                <View style={[styles.costPanel, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.monthTitle, { color: colors.text }]}>Spent over time</Text>
                    <Text style={[styles.logDetail, figures, { color: colors.textMuted }]}>{units.money(costs.this_year_cents)} this year</Text>
                  </View>
                  {line && (
                    <Svg width="100%" height={100} viewBox="0 0 300 100" preserveAspectRatio="none" accessibilityLabel={`Total spent over time, ${units.money(max)} in all`}>
                      <Polyline points={line} fill="none" stroke={colors.accent} strokeWidth={2} />
                    </Svg>
                  )}
                </View>
                <View style={[styles.costPanel, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.monthTitle, { color: colors.text }]}>Spent by service type</Text>
                    <Text style={[styles.logDetail, figures, { color: colors.textMuted }]}>Top {costs.top_service_types.length}</Text>
                  </View>
                  {costs.top_service_types.length === 0 ? (
                    <Text style={[styles.logDetail, { color: colors.textSecondary }]}>No costs recorded yet</Text>
                  ) : (
                    costs.top_service_types.map((t) => (
                      <View key={t.service_type_id} style={styles.barRow} accessible>
                        <View style={styles.logHeader}>
                          <Text style={[styles.logDetail, { color: colors.text, flex: 1 }]} numberOfLines={1}>{t.name}</Text>
                          <Text style={[styles.logDetail, figures, { color: colors.text }]}>{units.money(t.total_cents)}</Text>
                        </View>
                        <View style={[styles.barTrack, { backgroundColor: colors.raised }]}>
                          <View style={[styles.barFill, { width: `${(t.total_cents / top) * 100}%`, backgroundColor: colors.accent }]} />
                        </View>
                        <Text style={[styles.logDetail, { color: colors.textMuted }]}>{t.log_count} {t.log_count === 1 ? "log" : "logs"}</Text>
                      </View>
                    ))
                  )}
                </View>
              </>
            )}
          </View>
        );
      })()}

      </Animated.View>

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
  headerTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  headerMake: { fontSize: 13, fontWeight: "600" },
  headerModel: { fontSize: 22, fontWeight: "600", marginTop: 2 },
  specSubRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  specBadge: { fontSize: 12, fontWeight: "600" },
  headerVin: { fontSize: 12, fontFamily: "SpaceMono" },
  kpiRow: { flexDirection: "row", borderTopWidth: 1, marginTop: 14, paddingTop: 14 },
  kpi: { flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: 8 },
  kpiValue: { fontSize: 16, fontWeight: "600" },
  kpiLabelRow: { flexDirection: "row", alignItems: "center", gap: 2, marginTop: 2 },
  kpiLabel: { fontSize: 12, marginTop: 2 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, marginTop: 12, paddingTop: 12 },
  statusText: { fontSize: 13, fontWeight: "500", flex: 1 },
  primaryAction: { marginBottom: 16 },
  urgentAction: { alignSelf: "flex-end" },
  tabBar: { marginBottom: 16 },
  tabContent: { marginBottom: 20 },
  sectionBlock: { marginBottom: 18 },
  sectionHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  sectionTitle: { fontSize: 15, fontWeight: "600", marginBottom: 10 },
  seeAllText: { fontSize: 13, fontWeight: "600" },
  urgentCard: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 10 },
  urgentCardTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  urgentName: { fontSize: 15, fontWeight: "600", flex: 1 },
  statusBadgeText: { fontSize: 12, fontWeight: "600" },
  urgentMessage: { fontSize: 12, marginTop: 4, marginBottom: 10 },
  urgentActionRow: { flexDirection: "row", justifyContent: "flex-end" },
  emptyCard: { borderRadius: 12, borderWidth: 1, padding: 20, alignItems: "center" },
  emptyText: { fontSize: 13 },
  summaryCard: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 8 },
  overviewRow: { borderRadius: 12, borderWidth: 1, marginBottom: 8, overflow: "hidden" },
  overviewRowPress: { padding: 14 },
  overviewRowAction: { marginRight: 14, marginBottom: 14 },
  summaryTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  summaryName: { fontSize: 14, fontWeight: "600" },
  summaryTotal: { fontSize: 14, fontWeight: "600" },
  summaryMetaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  summaryDetail: { fontSize: 12 },
  logCard: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 8 },
  logHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  logService: { fontSize: 14, fontWeight: "600" },
  logCost: { fontSize: 14, fontWeight: "600" },
  logMeta: { flexDirection: "row", gap: 12, marginTop: 4 },
  logDetail: { fontSize: 12 },
  logNotes: { fontSize: 12, marginTop: 4 },
  itemRow: { borderTopWidth: 1, marginTop: 8, paddingTop: 6 },
  cfvRow: { borderTopWidth: 1, marginTop: 8, paddingTop: 6, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cfvBadge: { fontSize: 12, fontFamily: "SpaceMono" },
  activityTools: { flexDirection: "row", gap: 8, alignItems: "center", marginBottom: 14 },
  searchInput: { flex: 1, minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 14 },
  monthTitle: { fontSize: 14, fontWeight: "600" },
  costGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 12 },
  costCard: { flexBasis: "47%", flexGrow: 1, borderRadius: 12, borderWidth: 1, padding: 12, gap: 2 },
  costPanel: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 12 },
  barRow: { marginTop: 10, gap: 4 },
  barTrack: { height: 6, borderRadius: 3, overflow: "hidden" },
  barFill: { height: 6, borderRadius: 3 },
  deleteBtn: { marginTop: 10, minHeight: 48, borderRadius: 12, justifyContent: "center", alignItems: "center", backgroundColor: colors.danger },
  deleteBtnText: { color: colors.background, fontSize: 14, fontWeight: "600" },
});

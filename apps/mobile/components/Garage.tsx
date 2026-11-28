import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { setOutlineOrigin, takeOutlineOrigin } from "@/src/outlineFlight";
import { appleSpring } from "@/src/motion";
import { Tap } from "@/components/Tap";
import { StarButton } from "@/components/StarButton";
import { SegmentedTabs } from "@/components/SegmentedTabs";
import { useAppearance } from "@/src/appearance";
import { useRouter } from "expo-router";
import {
  BODY_TYPES,
  DECK_FIGURES,
  SILHOUETTES,
  computeFuelStats,
  daysBetweenISO,
  drivingPace,
  formatDaysAgo,
  todayISO,
  type DeckFigureId,
  type UpcomingMaintenanceItemData,
  STATUS_LABEL,
  ZONE_LABEL,
  drawableBodyType,
  groupByZone,
  summariseStatuses,
  zoneStatus,
  type DrawnZoneId,
  type ZoneId,
  type ZoneService,
} from "@carbaddie/core";
import { Text, TextInput } from "@/components/Themed";
import { Button, Icon, StatusDot } from "@/components/Controls";
import { Sheet } from "@/components/Sheet";
import { VehicleOutline } from "@/components/VehicleOutline";
import { figures, useTheme, TEXT } from "@/src/theme";
import { useServiceTypes, useServiceTypeSummaries, useVisitsForVehicle } from "@/src/hooks/useDatabase";
import { formatISO } from "@/src/dates";
import { useUpcomingMaintenance } from "@/src/hooks/useUpcomingMaintenance";
import { useUnits } from "@/src/hooks/useUnits";
import type { VehicleRead } from "@/src/types";

/** Everything a card needs about one vehicle: its due services grouped by the part they belong to. */
export function useGarageData(vehicle: VehicleRead) {
  const { data: summaries = [] } = useServiceTypeSummaries(vehicle.id);
  const { data: types = [] } = useServiceTypes();
  const items = useUpcomingMaintenance({ vehicle, serviceTypeSummaries: summaries, allServiceTypes: types });
  return useMemo(() => {
    const bodyType = drawableBodyType(vehicle.body_type, vehicle.make);
    const art = SILHOUETTES[bodyType];
    const services = items.map((i) => {
      const type = types.find((t) => t.id === i.serviceTypeId);
      return { serviceTypeId: i.serviceTypeId, name: i.serviceTypeName, status: i.status, message: i.message, slug: type?.slug ?? null, zone: type?.zone ?? null };
    });
    const groups = groupByZone(services, Object.keys(art.zones) as DrawnZoneId[], art.alias);
    const due = items
      .filter((i) => i.status === "Overdue" || i.status === "Upcoming")
      .sort((a, b) => (a.status === b.status ? 0 : a.status === "Overdue" ? -1 : 1));
    return { bodyType, art, items, groups, due };
  }, [items, types, vehicle.body_type, vehicle.make]);
}

export type SheetTarget = { vehicle: VehicleRead; zone: ZoneId | "due" | "parts" };

type Section = "due" | "parts" | "visits";

/**
 * A vehicle's big card on the deck. From the top: its name and star; the outline (its parts can be tapped);
 * one status line; the figures chosen in Settings, Appearance; then three categories (Due, Parts, Visits),
 * one open at a time, whose rows all show a chevron because they all open something. The name and the round
 * arrow floating at the bottom right both open the vehicle. Memoised: a swipe must not redraw the cards around it.
 */
// Cards out of view go back to their first tab (Due), every copy of them: the deck loops through copies of
// each card and moves back to the middle one after a swipe, so a remembered tab came back on one copy and not
// another, its pill sliding over from Due. Called when a swipe settles; only cards on another tab re-render.
const tabResets = new Set<(keepVehicleId: string | undefined) => void>();
export function resetDeckCardTabs(keepVehicleId: string | undefined) {
  tabResets.forEach((reset) => reset(keepVehicleId));
}

/** The least height left under a deck card's tabs for the fixed top to stay fixed (about three rows). */
const ROOM_UNDER_TABS = 180;

export const GarageCard = memo(function GarageCard({
  vehicle, width, height, onSheet, beforeUnstar,
}: {
  vehicle: VehicleRead;
  width: number;
  height: number;
  onSheet: (t: SheetTarget) => void;
  /** The deck's leaving animation, played before an unstar is saved. */
  beforeUnstar?: (commit: () => void) => void;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const units = useUnits();
  const { deckFigures } = useAppearance();
  const { bodyType, art, items, groups, due } = useGarageData(vehicle);
  const { data: visits = [] } = useVisitsForVehicle(vehicle.id);
  const upNext = items.filter((i) => i.status === "OK" && i.message.startsWith("Next due"));
  const label = BODY_TYPES.find((t) => t.id === bodyType)?.label ?? "Vehicle";
  const name = `${vehicle.make} ${vehicle.model}`;
  const outlineRef = useRef<ComponentRef<typeof View>>(null);
  // Remember where the outline is, so the vehicle page can fly it from here into its corner.
  const open = () => {
    const go = () => router.push(`/vehicle/${vehicle.id}`);
    const node = outlineRef.current;
    if (!node) return go();
    node.measureInWindow((x, y, width, height) => {
      if (width > 0) setOutlineOrigin(vehicle.id, { x, y, width, height });
      go();
    });
  };
  const [section, setSection] = useState<Section>("due");
  useEffect(() => {
    const reset = (keep: string | undefined) => {
      if (keep !== vehicle.id) setSection("due");
    };
    tabResets.add(reset);
    return () => {
      tabResets.delete(reset);
    };
  }, [vehicle.id]);
  const zoneOfService = (serviceTypeId: string): ZoneId => (Object.keys(groups) as ZoneId[]).find((z) => groups[z].some((s) => s.serviceTypeId === serviceTypeId)) ?? "other";
  const parts = ([...Object.keys(art.zones), "whole", "other"] as ZoneId[]).filter((z) => (groups[z]?.length ?? 0) > 0);

  // Everything down to the tabs stays put and only what is under the tabs scrolls, as long as that leaves the
  // list room (ROOM_UNDER_TABS); on a short screen the whole card scrolls instead, so the tabs stay reachable.
  const [topHeight, setTopHeight] = useState(0);
  const fixedTop = topHeight === 0 || topHeight <= height - ROOM_UNDER_TABS;
  const top = (
      <View style={styles.cardTop} onLayout={(e) => setTopHeight(Math.round(e.nativeEvent.layout.height))}>
        <View style={styles.headRow}>
          {/* The name opens the vehicle too; the star sits beside it, not inside it */}
          <Tap scale={0.97} accessibilityRole="button" accessibilityLabel={`${name}, open`} onPress={open} style={styles.headPress}>
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{name}</Text>
            <Text style={[styles.sub, { color: colors.textMuted }]} numberOfLines={1}>{[vehicle.year, label].filter(Boolean).join(" · ")}</Text>
          </Tap>
          <StarButton vehicle={vehicle} beforeUnstar={beforeUnstar} />
        </View>

        <View style={styles.outline} ref={outlineRef} collapsable={false}>
          <VehicleOutline bodyType={bodyType} zones={groups} onZone={(zone) => onSheet({ vehicle, zone })} />
        </View>

        <View accessible accessibilityLabel={summariseStatuses(items)} style={styles.summary}>
          <StatusDot status={due.some((d) => d.status === "Overdue") ? "overdue" : due.length ? "soon" : "ok"} />
          <Text style={[styles.summaryText, { color: colors.textSecondary }]}>{summariseStatuses(items)}</Text>
        </View>

        {deckFigures.length > 0 && <DeckFigures vehicle={vehicle} figures={deckFigures} due={due} upNext={upNext} />}

        <SegmentedTabs
          options={[["due", due.length ? `Due ${due.length}` : "Due"], ["parts", "Parts"], ["visits", "Visits"]] as const}
          value={section}
          onChange={setSection}
          label={`${name}: what to show`}
          style={styles.sections}
        />
      </View>
  );
  const body = (
        <FadeOnChange value={section}>
        {section === "due" && (
          <View>
            {due.slice(0, 4).map((item) => (
              <CardRow
                key={item.serviceTypeId}
                dot={item.status === "Overdue" ? "overdue" : "soon"}
                title={item.serviceTypeName}
                detail={item.message}
                onPress={() => onSheet({ vehicle, zone: zoneOfService(item.serviceTypeId) })}
              />
            ))}
            {due.length > 4 && <CardRow title={`All ${due.length} due`} onPress={() => onSheet({ vehicle, zone: "due" })} />}
            {due.length === 0 && upNext.length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Nothing due. Coming up</Text>
                {upNext.slice(0, 3).map((item) => (
                  <CardRow
                    key={item.serviceTypeId}
                    dot="ok"
                    title={item.serviceTypeName}
                    detail={item.message.replace(/^Next due /, "")}
                    onPress={() => onSheet({ vehicle, zone: zoneOfService(item.serviceTypeId) })}
                  />
                ))}
              </>
            )}
            {due.length === 0 && upNext.length === 0 && (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>
                {visits.length === 0 ? "Log a visit and Car Buddy works out what is due and when" : "Nothing due"}
              </Text>
            )}
          </View>
        )}

        {section === "parts" && (
          <View>
            {parts.length === 0 ? (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>No service types here yet</Text>
            ) : (
              parts.map((z) => (
                <CardRow
                  key={z}
                  dot={zoneStatus(groups[z])}
                  title={(art.labels as Record<string, string>)[z] ?? ZONE_LABEL[z]}
                  detail={`${groups[z].length} ${groups[z].length === 1 ? "service type" : "service types"}`}
                  onPress={() => onSheet({ vehicle, zone: z })}
                />
              ))
            )}
          </View>
        )}

        {section === "visits" && (
          <View>
            {visits.length === 0 ? (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>No visits yet</Text>
            ) : (
              visits.slice(0, 3).map((visit) => (
                <CardRow
                  key={visit.id}
                  title={visit.items.map((i) => i.service_type?.name ?? "Service").join(" + ") || "Service"}
                  detail={`${formatISO(visit.date)} · ${units.money(visit.total_cost_milli)}`}
                  onPress={() => router.push(visit.standalone ? `/vehicle/${vehicle.id}/edit-log/${visit.id}` : `/vehicle/${vehicle.id}/edit-visit/${visit.id}`)}
                />
              ))
            )}
          </View>
        )}
        </FadeOnChange>
  );

  return (
    <View style={[styles.card, { width, height, backgroundColor: colors.card, borderColor: colors.border }]}>
      {fixedTop ? (
        <>
          {top}
          <ScrollView overScrollMode="never" showsVerticalScrollIndicator={false} style={styles.flex} contentContainerStyle={styles.cardBody} nestedScrollEnabled>
            {body}
          </ScrollView>
        </>
      ) : (
        <ScrollView overScrollMode="never" showsVerticalScrollIndicator={false} contentContainerStyle={styles.cardBodyAll} nestedScrollEnabled>
          {top}
          <View style={styles.cardBody}>{body}</View>
        </ScrollView>
      )}

      {/* The way into the vehicle: bottom right, under the thumb, and it looks like a button. It floats over
          the card (no band of its own); the card's content ends above it, so the last row scrolls clear. */}
      <Tap accessibilityRole="button" accessibilityLabel={`Open ${name}`} onPress={open} style={[styles.openButton, { backgroundColor: colors.primary }]}>
        <Icon name="forward" color={colors.onPrimary} size={22} />
      </Tap>
    </View>
  );
});

/**
 * A card category's rows fading in when the category changes. A plain opacity spring, not a Reanimated
 * entering animation: those stayed at opacity 0 on a card rebuilt inside the deck list (a starred vehicle
 * left its Due rows blank). The first mount shows at once.
 */
function FadeOnChange({ value, children }: { value: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  const shown = useSharedValue(1);
  const last = useRef(value);
  // Before paint, so the new rows don't flash in fully for a frame first.
  useLayoutEffect(() => {
    if (last.current === value) return;
    last.current = value;
    if (reduce) return;
    shown.value = 0;
    shown.value = withTiming(1, { duration: 160, easing: Easing.out(Easing.cubic) });
  }, [value, reduce, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** A row in a card category: what it is, what it means, and a chevron because it opens something. */
function CardRow({ title, detail, dot, onPress }: { title: string; detail?: string; dot?: "overdue" | "soon" | "ok" | "none"; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Tap scale={0.97} accessibilityRole="button" accessibilityLabel={detail ? `${title}, ${detail}` : title} onPress={onPress} style={styles.cardRow}>
      {dot && <StatusDot status={dot} />}
      <View style={styles.flex}>
        <Text style={[styles.cardRowTitle, { color: colors.text }]} numberOfLines={1}>{title}</Text>
        {detail ? <Text style={[styles.cardRowDetail, { color: colors.textSecondary }]} numberOfLines={1}>{detail}</Text> : null}
      </View>
      <Icon name="chevron" color={colors.textMuted} size={18} />
    </Tap>
  );
}

/** The chosen figures, side by side: label above, value, then what the value is in. */
function DeckFigures({
  vehicle, figures: ids, due, upNext,
}: {
  vehicle: VehicleRead;
  figures: readonly DeckFigureId[];
  due: readonly UpcomingMaintenanceItemData[];
  upNext: readonly UpcomingMaintenanceItemData[];
}) {
  const { colors } = useTheme();
  const units = useUnits();
  const router = useRouter();
  const tiles = useMemo(() => {
    const today = todayISO();
    const year = today.slice(0, 4);
    const tile = (id: DeckFigureId): { label: string; value: string; caption: string } => {
      const label = DECK_FIGURES.find((f) => f.id === id)!.short;
      switch (id) {
        case "odometer":
          return { label, value: vehicle.current_mileage != null ? units.toDisplay(vehicle.current_mileage).toLocaleString() : "-", caption: units.unit };
        case "next_service": {
          const next = due[0] ?? upNext[0];
          if (!next) return { label, value: "-", caption: "Nothing due" };
          const when = next.status === "Overdue" ? "Now" : next.message.replace(/^(Next due|Due) in /, "In ").replace(/ or in .*$/, "");
          return { label, value: when, caption: next.serviceTypeName };
        }
        case "spent_year": {
          const cents = vehicle.maintenance_logs.filter((l) => l.date.startsWith(year)).reduce((s, l) => s + l.cost_milli, 0);
          return { label, value: units.amount(cents), caption: `${units.currencySymbol} this year` };
        }
        case "last_service": {
          const last = vehicle.maintenance_logs.reduce<string | null>((m, l) => (!m || l.date > m ? l.date : m), null);
          const days = last ? daysBetweenISO(last, today) : null;
          return { label, value: days != null ? formatDaysAgo(days) : "-", caption: last ? formatISO(last) : "No services yet" };
        }
        case "consumption": {
          const avg = computeFuelStats(vehicle.fuel_entries).average_l_per_100km;
          return avg != null
            ? { label, value: units.consumptionValue(avg).toLocaleString(undefined, { maximumFractionDigits: 1 }), caption: units.consumptionLabel }
            : { label, value: "-", caption: "Needs two full tanks" };
        }
        case "fuel_year": {
          const cents = vehicle.fuel_entries.filter((f) => f.date.startsWith(year)).reduce((s, f) => s + f.cost_milli, 0);
          return { label, value: units.amount(cents), caption: `${units.currencySymbol} this year` };
        }
        case "pace": {
          const pace = drivingPace(vehicle, today);
          return pace
            ? { label, value: units.toDisplay(Math.round(pace.km_per_month)).toLocaleString(), caption: `${units.unit} a month` }
            : { label, value: "-", caption: "Not enough readings" };
        }
      }
    };
    return ids.map((id) => ({ id, ...tile(id) }));
  }, [ids, vehicle, due, upNext, units]);
  return (
    <View style={styles.figures}>
      {tiles.map((t) => {
        const body = (
          <>
            <View style={styles.figureLabelRow}>
              <Text style={[styles.figureLabel, styles.flex, { color: colors.textMuted }]} numberOfLines={1}>{t.label}</Text>
              {t.id === "odometer" && <Icon name="chevron" color={colors.textMuted} size={12} />}
            </View>
            <Text style={[styles.figureValue, figures, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t.value}</Text>
            <Text style={[styles.figureCaption, { color: colors.textSecondary }]} numberOfLines={1}>{t.caption}</Text>
          </>
        );
        // The odometer opens a quick update (a new reading); the other figures only say what they are.
        return t.id === "odometer" ? (
          <Tap
            key={t.id}
            scale={0.97}
            accessibilityRole="button"
            accessibilityLabel={`${t.label}, ${t.value} ${t.caption}`}
            accessibilityHint="Update the odometer"
            onPress={() => router.push({ pathname: "/vehicle/[id]/odometer", params: { id: vehicle.id, quick: "1" } })}
            style={[styles.figure, { backgroundColor: colors.raised }]}
          >
            {body}
          </Tap>
        ) : (
          <View key={t.id} style={[styles.figure, { backgroundColor: colors.raised }]} accessible accessibilityLabel={`${t.label}, ${t.value} ${t.caption}`}>
            {body}
          </View>
        );
      })}
    </View>
  );
}

/**
 * The vehicle's outline, small, in the corner of its page. It arrives shrinking from the size it had on the
 * deck card, so the drawing reads as the same one getting out of the way; tapping it opens the big one.
 */
export function MiniOutline({ vehicle, onPress }: { vehicle: VehicleRead; onPress: () => void }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const { bodyType, groups } = useGarageData(vehicle);
  // Where the outline was on the card, if the page was opened from there (taken once).
  const [origin] = useState(() => takeOutlineOrigin(vehicle.id));
  const flies = !!origin && !reduce;
  const box = useRef<ComponentRef<typeof View>>(null);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const sc = useSharedValue(1);
  // The tile behind the small outline appears as it lands, so in flight it is the card's drawing alone.
  const tile = useSharedValue(flies ? 0 : 1);
  // Hidden only until its own spot is measured (one frame), then shown at the card's spot, fully opaque.
  const [placed, setPlaced] = useState(!flies);
  // Once: layout can be reported more than once, and a second start would restart the flight.
  const started = useRef(false);
  const fly = () => {
    if (started.current || !origin || !flies) return;
    started.current = true;
    box.current?.measureInWindow((x, y, w, h) => {
      const drawn = w - MINI_PAD * 2; // the drawing's width inside the tile
      if (drawn <= 0) return setPlaced(true);
      tx.value = origin.x + origin.width / 2 - (x + w / 2);
      ty.value = origin.y + origin.height / 2 - (y + h / 2);
      sc.value = origin.width / drawn;
      setPlaced(true);
      tx.value = withSpring(0, FLIGHT);
      ty.value = withSpring(0, FLIGHT);
      sc.value = withSpring(1, FLIGHT);
      tile.value = withDelay(280, withTiming(1, { duration: 200 }));
    });
  };
  const flight = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: sc.value }] }));
  const tileStyle = useAnimatedStyle(() => ({ opacity: tile.value }));
  return (
    <View style={[styles.mini, !placed && { opacity: 0 }]} ref={box} collapsable={false} onLayout={fly}>
      <Animated.View style={flight}>
        <Tap
          accessibilityRole="button"
          accessibilityLabel={`${vehicle.make} ${vehicle.model} outline, open`}
          accessibilityHint="Shows the outline large, with its parts"
          onPress={onPress}
          style={styles.miniBox}
        >
          <Animated.View style={[StyleSheet.absoluteFill, styles.miniTile, { backgroundColor: colors.raised }, tileStyle]} />
          <View pointerEvents="none">
            <VehicleOutline bodyType={bodyType} zones={groups} />
          </View>
        </Tap>
      </Animated.View>
    </View>
  );
}

const MINI_PAD = 6;
/** The outline's flight into the corner: Apple's smooth spring, no bounce. */
const FLIGHT = appleSpring(0.5);

/** The outline large, as on the deck card: tap a part to see its services. */
export function OutlineSheet({ vehicle, visible, onClose, onZone }: { vehicle: VehicleRead; visible: boolean; onClose: () => void; onZone: (zone: ZoneId) => void }) {
  const { colors } = useTheme();
  const { bodyType, groups, items } = useGarageData(vehicle);
  return (
    <Sheet visible={visible} title={`${vehicle.make} ${vehicle.model}`} subtitle="Tap a part to see its services" onClose={onClose}>
      <VehicleOutline bodyType={bodyType} zones={groups} onZone={onZone} />
      <View style={styles.summary}>
        <Text style={[styles.summaryText, { color: colors.textSecondary }]}>{summariseStatuses(items)}</Text>
      </View>
    </Sheet>
  );
}

/** The empty garage: a dashed outline and the one thing to do. */
export function EmptyGarage({ onAdd }: { onAdd: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.empty, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <VehicleOutline bodyType="car" zones={{ engine: [], wheels: [], underbody: [], cabin: [], lights: [], whole: [], other: [] }} dashed />
      <Text style={[styles.emptyTitle, { color: colors.text }]}>Add your first vehicle</Text>
      <Text style={[styles.emptyBody, { color: colors.textSecondary }]}>Pick its type and your garage gets a matching outline that shows what is due.</Text>
      <Button label="Add vehicle" onPress={onAdd} style={styles.emptyButton} />
    </View>
  );
}

/** The services of one part (or all that are due), each with a way to log it. */
export function ServicesSheet({ target, onClose }: { target: SheetTarget | null; onClose: () => void }) {
  // The body calls hooks that need a vehicle, so it only exists once there has been a target; it
  // keeps showing the last one while the sheet slides out, instead of vanishing mid-exit.
  const [shown, setShown] = useState(target);
  useEffect(() => {
    if (target) setShown(target);
  }, [target]);
  return shown ? <ServicesSheetBody key={shown.vehicle.id} target={shown} visible={!!target} onClose={onClose} /> : null;
}

function ServicesSheetBody({ target, visible, onClose }: { target: SheetTarget; visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const router = useRouter();
  const vehicle = target.vehicle;
  const { art, groups, due } = useGarageData(vehicle);
  const name = `${vehicle.make} ${vehicle.model}`;

  const log = (serviceTypeId: string) => {
    onClose();
    router.push({ pathname: "/vehicle/[id]/add-log", params: { id: vehicle.id, serviceTypeId } });
  };

  const serviceRows = (list: Pick<ZoneService, "serviceTypeId" | "name" | "status" | "message">[]) =>
    list.length === 0 ? (
      <Text style={[styles.sheetEmpty, { color: colors.textSecondary }]}>No service types here yet</Text>
    ) : (
      list.map((s) => (
        <View key={s.serviceTypeId} style={[styles.sheetRow, { borderBottomColor: colors.border }]}>
          <StatusDot status={s.status === "Overdue" ? "overdue" : s.status === "Upcoming" ? "soon" : s.status === "OK" ? "ok" : "none"} />
          <View style={styles.flex}>
            <Text style={[styles.rowName, { color: colors.text }]}>{s.name}</Text>
            <Text style={[styles.sheetMsg, { color: colors.textSecondary }]}>
              {s.status === "NeverDone" || s.status === "NoInterval" ? STATUS_LABEL[s.status] : `${STATUS_LABEL[s.status]} · ${s.message}`}
            </Text>
          </View>
          <Button label="Log" variant="outline" onPress={() => log(s.serviceTypeId)} style={styles.logButton} />
        </View>
      ))
    );

  if (target.zone === "parts") {
    const zones = ([...Object.keys(art.zones), "whole", "other"] as ZoneId[]).filter((z) => (groups[z]?.length ?? 0) > 0 || z in art.zones);
    return (
      <Sheet visible={visible} title="Parts" subtitle={name} onClose={onClose}>
        <PartsList groups={groups} zones={zones} labels={art.labels} />
      </Sheet>
    );
  }
  if (target.zone === "due") {
    return (
      <Sheet visible={visible} title="Due" subtitle={name} onClose={onClose}>
        {serviceRows(due.map((d) => ({ serviceTypeId: d.serviceTypeId, name: d.serviceTypeName, status: d.status, message: d.message })))}
      </Sheet>
    );
  }
  const zone = target.zone;
  const title = (zone in art.labels ? art.labels[zone as DrawnZoneId] : undefined) ?? ZONE_LABEL[zone];
  const list = [...groups[zone]].sort((a, b) => rank(a.status) - rank(b.status));
  return (
    <Sheet visible={visible} title={title} subtitle={name} onClose={onClose}>
      {serviceRows(list)}
    </Sheet>
  );
}

const rank = (s: string) => (s === "Overdue" ? 0 : s === "Upcoming" ? 1 : 2);

function PartsList({ groups, zones, labels }: { groups: Record<ZoneId, ZoneService[]>; zones: ZoneId[]; labels: Partial<Record<DrawnZoneId, string>> }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState<ZoneId | null>(null);
  return (
    <View>
      {zones.map((z) => {
        const status = zoneStatus(groups[z]);
        const title = ((labels as Record<string, string>)[z] ?? ZONE_LABEL[z]) + ` (${groups[z].length})`;
        return (
          <View key={z}>
            <Tap scale={0.97} accessibilityRole="button" accessibilityState={{ expanded: open === z }} onPress={() => setOpen(open === z ? null : z)} style={[styles.sheetRow, { borderBottomColor: colors.border }]}>
              <StatusDot status={status} />
              <Text style={[styles.rowName, styles.flex, { color: colors.text }]}>{title}</Text>
              <Icon name={open === z ? "chevronDown" : "chevron"} color={colors.textMuted} size={16} />
            </Tap>
            {open === z &&
              groups[z].map((s) => (
                <Text key={s.serviceTypeId} style={[styles.partItem, { color: colors.textSecondary }]}>
                  {s.name} · {STATUS_LABEL[s.status]}
                </Text>
              ))}
          </View>
        );
      })}
    </View>
  );
}

/** The vehicles that are not on the deck, searchable. Tapping one opens it. */
export function OthersSheet({ vehicles, visible, onClose }: { vehicles: VehicleRead[]; visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const router = useRouter();
  const units = useUnits();
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? vehicles.filter((v) => `${v.make} ${v.model} ${v.vin ?? ""}`.toLowerCase().includes(q)) : vehicles;
  }, [vehicles, query]);
  const leaving = useLeaving(shown, query === "");
  return (
    <Sheet visible={visible} title="Other vehicles" subtitle="Star one to put it on the deck" onClose={onClose}>
      {vehicles.length > 5 && (
        <TextInput
          style={[styles.search, { backgroundColor: colors.raised, color: colors.text, borderColor: colors.border }]}
          value={query}
          onChangeText={setQuery}
          placeholder="Search"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Search other vehicles"
        />
      )}
      {/* A starred vehicle leaves for the deck: its row fades and folds its own height away, so the rows
          below and the sheet's edge follow it. (Layout transitions inside a Modal start from the wrong place
          on Android: the list slid in from outside the sheet.) */}
      {withLeaving(shown, leaving).map(({ item: v, gone }) => (
        <FoldAway key={v.id} gone={gone}>
          <VehicleRow
            vehicle={v}
            onOpen={() => {
              onClose();
              router.push(`/vehicle/${v.id}`);
            }}
          />
        </FoldAway>
      ))}
    </Sheet>
  );
}

const FOLD_MS = 240;
type Leaving<T> = { item: T; after: string | null };

/**
 * Rows that just left a list, kept for FOLD_MS so they can fold away, each with the id of the row it
 * followed. Worked out while rendering (not in an effect), so a leaving row is never missing for a frame.
 */
function useLeaving<T extends { id: string }>(items: readonly T[], enabled: boolean): Leaving<T>[] {
  const reduce = useReducedMotion();
  const [prev, setPrev] = useState(items);
  const [leaving, setLeaving] = useState<Leaving<T>[]>([]);
  if (prev !== items) {
    setPrev(items);
    const ids = new Set(items.map((i) => i.id));
    const left = enabled && !reduce
      ? prev.flatMap((item, k) => (ids.has(item.id) ? [] : [{ item, after: k > 0 ? prev[k - 1].id : null }]))
      : [];
    setLeaving((l) => [...l.filter((x) => !ids.has(x.item.id)), ...left]);
  }
  useEffect(() => {
    if (leaving.length === 0) return;
    const t = setTimeout(() => setLeaving([]), FOLD_MS);
    return () => clearTimeout(t);
  }, [leaving]);
  return leaving;
}

/** The list with its leaving rows put back where they were. */
function withLeaving<T extends { id: string }>(items: readonly T[], leaving: readonly Leaving<T>[]): { item: T; gone: boolean }[] {
  const out: { item: T; gone: boolean }[] = leaving.filter((l) => l.after === null).map((l) => ({ item: l.item, gone: true }));
  const placed = new Set(out.map((o) => o.item.id));
  for (const item of items) {
    out.push({ item, gone: false });
    for (const l of leaving) if (l.after === item.id && !placed.has(l.item.id)) { out.push({ item: l.item, gone: true }); placed.add(l.item.id); }
  }
  for (const l of leaving) if (!placed.has(l.item.id)) out.push({ item: l.item, gone: true });
  return out;
}

/** A row that, once gone, fades and folds its height to nothing (accelerating, as things leave). */
function FoldAway({ gone, children }: { gone: boolean; children: ReactNode }) {
  const height = useSharedValue(-1);
  const left = useSharedValue(1);
  useEffect(() => {
    if (gone) left.value = withTiming(0, { duration: FOLD_MS, easing: Easing.inOut(Easing.cubic) });
  }, [gone, left]);
  const style = useAnimatedStyle(() =>
    height.value < 0 || left.value === 1 ? {} : { height: height.value * left.value, opacity: left.value * left.value, overflow: "hidden" },
  );
  return (
    <Animated.View
      style={style}
      pointerEvents={gone ? "none" : "auto"}
      onLayout={(e) => {
        if (!gone) height.value = e.nativeEvent.layout.height;
      }}
    >
      {children}
    </Animated.View>
  );
}

/** A vehicle in a list: its due state, name, odometer and star. Tapping the row opens it. */
function VehicleRow({ vehicle, onOpen }: { vehicle: VehicleRead; onOpen: () => void }) {
  const { colors } = useTheme();
  const units = useUnits();
  return (
    <Tap scale={0.97} accessibilityRole="button" accessibilityLabel={`${vehicle.make} ${vehicle.model}, open`} onPress={onOpen} style={[styles.sheetRow, { borderBottomColor: colors.border }]}>
      <OtherStatus vehicle={vehicle} />
      <Text style={[styles.rowName, styles.flex, { color: colors.text }]} numberOfLines={1}>{vehicle.make} {vehicle.model}</Text>
      <Text style={[styles.sheetMsg, figures, { color: colors.textSecondary }]}>{vehicle.current_mileage != null ? units.distance(vehicle.current_mileage) : ""}</Text>
      <StarButton vehicle={vehicle} />
    </Tap>
  );
}

/** Nothing starred yet: the deck is the starred vehicles, so say so and list them with their stars. */
export function StarPrompt({ vehicles }: { vehicles: VehicleRead[] }) {
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <ScrollView overScrollMode="never" contentContainerStyle={[styles.empty, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.emptyTitle, { color: colors.text, marginTop: 0 }]} accessibilityRole="header">Star a vehicle</Text>
      <Text style={[styles.emptyBody, { color: colors.textSecondary, marginBottom: 12 }]}>Starred vehicles are the big cards here</Text>
      {vehicles.map((v) => (
        <VehicleRow key={v.id} vehicle={v} onOpen={() => router.push(`/vehicle/${v.id}`)} />
      ))}
    </ScrollView>
  );
}

function OtherStatus({ vehicle }: { vehicle: VehicleRead }) {
  const { due } = useGarageData(vehicle);
  return <StatusDot status={due.some((d) => d.status === "Overdue") ? "overdue" : due.length ? "soon" : "ok"} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderRadius: 24, borderWidth: 1, overflow: "hidden" },
  cardTop: { paddingHorizontal: 16, paddingTop: 16 },
  // Room under the content for the open arrow, so the last row can scroll clear of it.
  cardBody: { paddingHorizontal: 16, paddingBottom: 76 },
  cardBodyAll: { flexGrow: 1 },
  headRow: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
  headPress: { flex: 1, minHeight: 48, justifyContent: "center" },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 12, minHeight: 48 },
  name: { ...TEXT.title },
  sub: { ...TEXT.label, marginTop: 2 },
  odo: { alignItems: "flex-end" },
  odoValue: { ...TEXT.heading },
  outline: { marginTop: 8, marginBottom: 4 },
  summary: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, marginBottom: 4 },
  summaryText: { ...TEXT.caption },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  // When a row is short of room the name gives way, not the due text: "in 63,448 km" cut to "in 63,4…"
  // hid the part that matters.
  rowName: { ...TEXT.heading, flexShrink: 1 },
  rowMsg: { ...TEXT.caption, flexShrink: 0, marginLeft: "auto", maxWidth: "60%" },
  hint: { ...TEXT.caption, marginTop: 16, },
  visitDate: { ...TEXT.label, minWidth: 86 },
  sectionLabel: { ...TEXT.label, marginTop: 12, marginBottom: 2 },
  more: { minHeight: 44, justifyContent: "center", paddingLeft: 18 },
  moreText: { ...TEXT.label },
  sections: { marginTop: 14, marginBottom: 4 },
  // Above the rest of the page while it flies in from the card.
  mini: { width: 96, minHeight: 48, zIndex: 10 },
  miniBox: { paddingHorizontal: MINI_PAD, paddingVertical: 4 },
  miniTile: { borderRadius: 12 },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56 },
  cardRowTitle: { ...TEXT.body },
  cardRowDetail: { ...TEXT.caption },
  figures: { flexDirection: "row", gap: 8, marginTop: 12 },
  figure: { flex: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
  figureLabelRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  figureLabel: { ...TEXT.label },
  figureValue: { ...TEXT.heading, marginTop: 2 },
  figureCaption: { ...TEXT.label },
  openButton: { position: "absolute", right: 14, bottom: 14, width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  empty: { borderRadius: 24, borderWidth: 1, padding: 20, margin: 16 },
  emptyTitle: { ...TEXT.title, marginTop: 12, textAlign: "center" },
  emptyBody: { ...TEXT.caption, marginTop: 6, textAlign: "center" },
  emptyButton: { marginTop: 16 },
  sheetRow: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  sheetMsg: { ...TEXT.caption, marginTop: 2 },
  sheetEmpty: { ...TEXT.caption, paddingVertical: 20, textAlign: "center" },
  logButton: { minWidth: 64, paddingHorizontal: 12 },
  partItem: { ...TEXT.caption, paddingLeft: 18, paddingVertical: 6 },
  search: { ...TEXT.input, minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, marginBottom: 8 },
});

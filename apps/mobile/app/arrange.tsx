import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PanResponder, ScrollView, StyleSheet, View } from "react-native";
import { moveInGarage, moveInGarageTo, splitGarage } from "@carbaddie/core";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { ROW_LAYOUT } from "@/src/motion";
import { Text } from "@/components/Themed";
import { Icon, IconButton } from "@/components/Controls";
import { TOUCH, useTheme } from "@/src/theme";
import { haptic } from "@/src/haptics";
import { useGarageOrder, useSetGarageOrder, useVehicles } from "@/src/hooks/useDatabase";
import type { VehicleRead } from "@/src/types";

const ROW_H = TOUCH + 8;
/** The others make room for the dragged row in this long. */
const MAKE_ROOM = { duration: 200, easing: Easing.out(Easing.cubic) } as const;

/**
 * Arrange the garage: the order of the deck cards and of the other vehicles. The order is a synced
 * preference, so the desktop shows the same. What is on the deck stays the favourite switch's job.
 * Drag a row by its handle (it lifts to 105% and the others slide out of its way in 200 ms), or use
 * the arrows. The order is saved once, on drop.
 */
export default function ArrangeScreen() {
  const { colors } = useTheme();
  const { data: vehicles = [] } = useVehicles();
  const { data: order = [] } = useGarageOrder();
  const setOrder = useSetGarageOrder();
  // A dropped order shows at once, before the save comes back.
  const [pending, setPending] = useState<string[] | null>(null);
  const garage = useMemo(() => splitGarage(vehicles, pending ?? order), [vehicles, order, pending]);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (pending && pending.join() === order.join()) setPending(null);
  }, [order, pending]);

  const save = (next: string[] | null) => {
    if (!next) return;
    setPending(next);
    // Cleared once the save settles either way, so an order changed by a sync can't leave it stuck.
    setOrder.mutate(next, { onSettled: () => setPending(null) });
  };

  const group = (title: string, list: VehicleRead[]) =>
    list.length > 0 && (
      <View style={styles.group}>
        <Text style={[styles.groupTitle, { color: colors.textSecondary }]}>{title}</Text>
        <DragList
          list={list}
          onMove={(id, step) => save(moveInGarage(garage, id, step))}
          onDrop={(id, to) => save(moveInGarageTo(garage, id, to))}
          onDragging={setDragging}
        />
      </View>
    );

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} scrollEnabled={!dragging}>
      <Text style={[styles.hint, { color: colors.textMuted }]}>
        The first card is the one the garage opens on. Drag a vehicle by its handle, or use the arrows. The order is the same on all your devices.
      </Text>
      {group("Garage deck", garage.deck)}
      {group("Other vehicles", garage.others)}
    </ScrollView>
  );
}

function DragList({
  list,
  onMove,
  onDrop,
  onDragging,
}: {
  list: VehicleRead[];
  onMove: (id: string, step: -1 | 1) => void;
  onDrop: (id: string, to: number) => void;
  onDragging: (on: boolean) => void;
}) {
  const { colors } = useTheme();
  const [drag, setDrag] = useState<{ id: string; from: number; to: number } | null>(null);
  // After a drop the list re-renders in its new order with no offsets: no layout animation for that
  // one frame, or rows would glide from where they were.
  const [settling, setSettling] = useState(false);
  useEffect(() => {
    if (!settling) return;
    const frame = requestAnimationFrame(() => setSettling(false));
    return () => cancelAnimationFrame(frame);
  }, [settling, list]);

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {list.map((v, i) => {
        let shift = 0;
        if (drag && v.id !== drag.id) {
          if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -1;
          if (drag.from > drag.to && i >= drag.to && i < drag.from) shift = 1;
        }
        return (
          <DragRow
            key={v.id}
            vehicle={v}
            index={i}
            count={list.length}
            shift={shift}
            animateLayout={!drag && !settling}
            settling={settling}
            onMove={onMove}
            onStart={() => {
              onDragging(true);
              setDrag({ id: v.id, from: i, to: i });
            }}
            onOver={(to) => setDrag((d) => (d && d.to !== to ? { ...d, to } : d))}
            onEnd={(to) => {
              onDragging(false);
              setDrag(null);
              setSettling(true);
              if (to !== i) onDrop(v.id, to);
            }}
          />
        );
      })}
    </View>
  );
}

function DragRow({
  vehicle,
  index,
  count,
  shift,
  animateLayout,
  settling,
  onMove,
  onStart,
  onOver,
  onEnd,
}: {
  vehicle: VehicleRead;
  index: number;
  count: number;
  shift: number;
  animateLayout: boolean;
  settling: boolean;
  onMove: (id: string, step: -1 | 1) => void;
  onStart: () => void;
  onOver: (to: number) => void;
  onEnd: (to: number) => void;
}) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const y = useSharedValue(0); // the finger's travel while this row is dragged
  const room = useSharedValue(0); // the slide out of the dragged row's way
  const lift = useSharedValue(1);
  const [lifted, setLifted] = useState(false);
  const name = `${vehicle.make} ${vehicle.model}`;

  useEffect(() => {
    // While settling (the drop just landed) the offsets are spent at once, not slid back.
    room.value = reduce || settling ? shift * ROW_H : withTiming(shift * ROW_H, MAKE_ROOM);
  }, [shift, reduce, settling, room]);
  // The row now sits at its new place in the list: drop whatever offset carried it there.
  useLayoutEffect(() => {
    y.value = 0;
    room.value = 0;
  }, [index, y, room]);

  // Latest values for the responder, which is made once.
  const live = useRef({ index, count, onStart, onOver, onEnd, reduce });
  live.current = { index, count, onStart, onOver, onEnd, reduce };
  const target = useRef(index);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          const { onStart, reduce } = live.current;
          target.current = live.current.index;
          y.value = 0;
          lift.value = reduce ? 1.05 : withSpring(1.05, { damping: 18, stiffness: 420 });
          setLifted(true);
          haptic.selection();
          onStart();
        },
        onPanResponderMove: (_e, g) => {
          const { index, count, onOver } = live.current;
          const min = -index * ROW_H;
          const max = (count - 1 - index) * ROW_H;
          y.value = Math.max(min, Math.min(max, g.dy));
          const to = Math.max(0, Math.min(count - 1, index + Math.round(g.dy / ROW_H)));
          if (to !== target.current) {
            target.current = to;
            haptic.selection();
            onOver(to);
          }
        },
        onPanResponderRelease: () => finish(),
        onPanResponderTerminate: () => finish(),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  function finish() {
    const { index, onEnd, reduce } = live.current;
    const to = target.current;
    const settle = (to - index) * ROW_H;
    // Glide into the gap, then hand over to the new order.
    y.value = reduce ? settle : withTiming(settle, MAKE_ROOM);
    lift.value = reduce ? 1 : withTiming(1, MAKE_ROOM);
    setTimeout(
      () => {
        setLifted(false);
        onEnd(to);
        if (to === index) y.value = 0; // dropped where it was: no new place to reset at
      },
      reduce ? 0 : MAKE_ROOM.duration,
    );
  }

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value + room.value }, { scale: lift.value }],
  }));

  return (
    <Animated.View
      layout={animateLayout ? ROW_LAYOUT : undefined}
      style={[
        styles.row,
        index > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
        lifted && [styles.lifted, { backgroundColor: colors.card, borderColor: colors.border }],
        style,
      ]}
    >
      <View
        {...responder.panHandlers}
        style={styles.handle}
        accessible
        accessibilityLabel={`Drag to move ${name}`}
        accessibilityHint="Or use the arrows"
      >
        <Icon name="arrange" color={colors.textMuted} size={20} />
      </View>
      <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{name}</Text>
      <IconButton name="up" label={`Move ${name} earlier`} color={colors.text} disabled={index === 0} onPress={() => onMove(vehicle.id, -1)} />
      <IconButton name="down" label={`Move ${name} later`} color={colors.text} disabled={index === count - 1} onPress={() => onMove(vehicle.id, 1)} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40, gap: 20 },
  hint: { fontSize: 13 },
  group: { gap: 8 },
  groupTitle: { fontSize: 13, fontWeight: "600" },
  card: { borderRadius: 14, borderWidth: 1, paddingRight: 4 },
  row: { height: ROW_H, flexDirection: "row", alignItems: "center" },
  handle: { width: TOUCH, height: ROW_H, alignItems: "center", justifyContent: "center" },
  lifted: {
    zIndex: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 8,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  name: { flex: 1, fontSize: 15, fontWeight: "500" },
});

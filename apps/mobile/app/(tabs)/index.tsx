import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, PixelRatio, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { Tap } from "@/components/Tap";
import { Skeleton } from "@/components/Skeleton";
import { haptic } from "@/src/haptics";
import { useRouter } from "expo-router";
import { splitGarage } from "@carbaddie/core";
import { Text } from "@/components/Themed";
import { Button, Icon } from "@/components/Controls";
import { EmptyGarage, GarageCard, OthersSheet, resetDeckCardTabs, ServicesSheet, type SheetTarget, StarPrompt } from "@/components/Garage";
import { useTheme, TEXT } from "@/src/theme";
import { useAppearance } from "@/src/appearance";
import { useGarageOrder, useVehicles } from "@/src/hooks/useDatabase";
import { usePullToSync } from "@/src/hooks/usePullToSync";
import type { VehicleRead } from "@/src/types";

const GAP = 10;
const SIDE = 16;
/**
 * A looping deck is the deck repeated this many times, opened in the middle: hundreds of swipes
 * either way before an end, with no jump to hide (and only the cards near the one in view exist).
 */
// Looping: the deck three times over, opened on the middle copy, and quietly moved back to the middle copy
// after every swipe (the cards are the same, so it doesn't show). 400 copies in a virtualized list built a
// fresh card (queries, the due engine, the outline) on every swipe, which is what made looping lag.
const LOOP_ROUNDS = 3;
/** The round the looping deck opens in and comes back to after each swipe. */
const MIDDLE_ROUND = Math.floor(LOOP_ROUNDS / 2);

/** Height kept under the cards for the dots (shown with two cards or more). */
const DOTS_ROW = 28;
/** Unstarring the card in view: it slides a little left and fades (leave, accelerating), the change is saved,
 *  then the deck slides in from the right and fades up (arrive, decelerating). */
const DECK_LEAVE = 180;
const DECK_ARRIVE = 320;
const DECK_SHIFT = 24;

/** `copy`: which round of the looping deck the card is in (0 when not looping). */
type DeckItem = { kind: "vehicle"; vehicle: VehicleRead; key: string; copy: number } | { kind: "add"; key: string };

/**
 * The home screen: your favourite vehicles as big cards you swipe between, the rest behind one
 * row above them, and Add visit always at the bottom for the card in view. With "Loop the garage
 * deck" on (Appearance), the cards go round and ease in size and opacity as they pass the centre.
 */
export default function GarageScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const pull = usePullToSync();
  const { width } = useWindowDimensions();
  const { data: vehicles = [], isLoading } = useVehicles();
  const { data: order = [] } = useGarageOrder();
  const { deck, others } = useMemo(() => splitGarage(vehicles, order), [vehicles, order]);
  const { loopDeck } = useAppearance();
  const reduceMotion = useReducedMotion();

  const [areaHeight, setAreaHeight] = useState(0);
  const [sheet, setSheet] = useState<SheetTarget | null>(null);
  const [othersOpen, setOthersOpen] = useState(false);
  useEffect(() => {
    if (others.length === 0) setOthersOpen(false);
  }, [others.length]);

  const n = deck.length;
  const several = n > 1;
  const loop = loopDeck && several;
  // Depth while swiping: the card in view full size, its neighbours a little smaller and dimmer.
  const animate = several && !reduceMotion;
  // Measured in whole pixels: Android snaps by a whole number of pixels (it drops the fraction), so a card
  // laid out at a fractional width drifted off the snap point a little more with every card along, and each
  // swipe ended off-centre and had to glide back.
  const density = PixelRatio.get();
  const toPx = (dp: number) => Math.round(dp * density);
  const cardPx = toPx(several ? width * 0.86 : width - SIDE * 2);
  const intervalPx = cardPx + toPx(GAP);
  const cardWidth = cardPx / density;
  const interval = intervalPx / density;
  // With several cards the one in view sits in the middle, its neighbours peeking in on both sides.
  const sidePad = (several ? Math.round((toPx(width) - cardPx) / 2) : toPx(SIDE)) / density;
  // Half a pixel over, so float rounding can't truncate it to one pixel short.
  const snapInterval = (intervalPx + 0.5) / density;
  // The row for the dots is kept even with one card, so starring a second vehicle doesn't shrink the card.
  const cardHeight = Math.max(0, areaHeight - DOTS_ROW - 8);
  const start = loop ? n * Math.floor(LOOP_ROUNDS / 2) : 0;

  // The card in view, as a position in the list (it repeats the deck when looping).
  const [position, setPosition] = useState(start);
  const positionRef = useRef(start);
  const scrollX = useRef(new Animated.Value(start * interval)).current;
  // Animated.FlatList's instance: only scrollToOffset is used.
  const listRef = useRef<{ scrollToOffset: (o: { offset: number; animated?: boolean }) => void } | null>(null);
  const contentWidth = useRef(0);

  /**
   * Snapping is the platform's job, but a fling can still end between two cards (two halves on
   * screen). When a swipe comes to rest off a card, glide to the nearest one. The very end of a
   * deck that isn't looping (the Add vehicle card) is left where it is.
   */
  const settle = (x: number) => {
    // Once the swipe has come to rest, every card but the one in view goes back to Due (off screen, so
    // nothing is seen changing; only cards on another tab re-render).
    resetDeckCardTabs(viewIdRef.current);
    const end = contentWidth.current - width;
    if (!loop && end > 0 && x >= end - 2) return;
    const target = Math.round(x / interval) * interval;
    if (Math.abs(target - x) > 1) {
      listRef.current?.scrollToOffset({ offset: target, animated: !reduceMotion });
      if (loop) setTimeout(() => recenter(target), reduceMotion ? 0 : 380);
    } else if (loop) {
      recenter(target);
    }
  };
  // Back to the same card in the middle copy, without moving anything on screen.
  const recenter = (x: number) => {
    const p = Math.round(x / interval);
    if (p >= n && p < 2 * n) return;
    const q = (((p % n) + n) % n) + n;
    positionRef.current = q;
    // scrollX is left to follow the scroll event: set here, it could land a frame before the list moves, and
    // that frame drew the card in view as if it were off-centre (shrunk and dimmed), a flicker at the wrap.
    listRef.current?.scrollToOffset({ offset: q * interval, animated: false });
  };

  const index = loop ? ((position % n) + n) % n : Math.min(position, Math.max(0, n - 1));
  const current = deck[index];
  // The place (0..n-1) of the card in view, kept from the last scroll or deck change. Not worked out from the
  // position in render: after a star the position still counts the old deck, so it pointed one card too far.
  const indexRef = useRef(index);
  // A looping list is rebuilt (see its key) when it starts, the deck size changes or the phone turns:
  // it opens on the same card, in the middle of the repeats.
  const opening = loop ? start + Math.min(index, n - 1) : 0;
  // The vehicle in view, by id, so a change to the deck (a star added or removed, a sync) keeps it in view.
  const viewIdRef = useRef<string | undefined>(undefined);
  const deckRef = useRef(deck);
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const deckKey = deck.map((v) => v.id).join();
  // The card in view leaving the deck (its star tapped): -1 gone left, 0 in place, 1 waiting at the right.
  // The list can't animate its own cells (they change in a later commit), so the deck as a whole does it.
  const deckFx = useRef(new Animated.Value(0)).current;
  const leaving = useRef(false);
  const leaveDeck = useCallback(
    (commit: () => void) => {
      leaving.current = true;
      Animated.timing(deckFx, { toValue: -1, duration: DECK_LEAVE, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
        commit();
        // If the change never lands (an error), come back rather than stay hidden.
        setTimeout(() => {
          if (leaving.current) {
            leaving.current = false;
            Animated.timing(deckFx, { toValue: 0, duration: DECK_ARRIVE, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
          }
        }, 1500);
      });
    },
    [deckFx],
  );
  // Animated styles are built once: a new interpolation on every render makes the native driver tear down
  // and rebuild its nodes on the UI thread, which cost a 30 ms frame each time a card crossed the middle.
  const deckStyle = useMemo(
    () => ({
      opacity: deckFx.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }),
      transform: [{ translateX: deckFx.interpolate({ inputRange: [-1, 0, 1], outputRange: [-DECK_SHIFT, 0, DECK_SHIFT] }) }],
    }),
    [deckFx],
  );
  // A layout effect, so the list moves in the same frame as the cards change. A star adds or removes a card,
  // which shifts every card after it by one place; moved a frame later (as it was), the list showed the card now
  // at its old offset, half-way between two (shrunk and dimmed), then jumped back to the one in view.
  useLayoutEffect(() => {
    // Stay on the same vehicle if it is still on the deck, else on the card now at its place. The list is
    // moved there too: resetting only the position left the list where it was (on the Add vehicle tile,
    // or between cards) while the Add visit bar named another vehicle.
    const ids = deck.map((v) => v.id);
    let i = viewIdRef.current ? ids.indexOf(viewIdRef.current) : -1;
    if (i < 0) i = Math.max(0, Math.min(indexRef.current, n - 1));
    indexRef.current = i;
    const p = loop ? start + i : i;
    viewIdRef.current = ids[i];
    deckRef.current = deck;
    positionRef.current = p;
    setPosition(p);
    scrollX.setValue(p * interval);
    const arrive = leaving.current;
    leaving.current = false;
    // Once the list exists, at once; on first show it opens there itself (initialScrollIndex).
    const list = listRef.current;
    list?.scrollToOffset({ offset: p * interval, animated: false });
    const frame = requestAnimationFrame(() => {
      if (!list) listRef.current?.scrollToOffset({ offset: p * interval, animated: false });
      if (arrive) {
        deckFx.setValue(1);
        Animated.timing(deckFx, { toValue: 0, duration: DECK_ARRIVE, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      }
    });
    return () => cancelAnimationFrame(frame);
    // deck itself changes identity on every refetch; deckKey says when its cards changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckKey, loop, start, n, interval, scrollX]);

  const data: DeckItem[] = useMemo(() => {
    // Keyed by vehicle and copy, not by place: when a star adds or removes a card, every other card keeps its
    // key and stays built (keyed by place, all 3 × n cards were rebuilt at once, a 600 ms frame on the phone).
    if (loop) return Array.from({ length: n * LOOP_ROUNDS }, (_, i) => ({ kind: "vehicle" as const, vehicle: deck[i % n], key: `${deck[i % n].id}-${Math.floor(i / n)}`, copy: Math.floor(i / n) }));
    return [
      ...deck.map((vehicle): DeckItem => ({ kind: "vehicle", vehicle, key: vehicle.id, copy: MIDDLE_ROUND })),
      ...(several ? [{ kind: "add", key: "add" } as DeckItem] : []),
    ];
  }, [deck, loop, n, several]);

  // Tracks the card in view while scrolling (momentum end alone is unreliable on web).
  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
        useNativeDriver: true,
        listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
          const p = Math.max(0, Math.round(e.nativeEvent.contentOffset.x / interval));
          if (p !== positionRef.current) {
            positionRef.current = p;
            const d = deckRef.current;
            if (d.length > 0 && (loopRef.current || p < d.length)) {
              indexRef.current = ((p % d.length) + d.length) % d.length;
              viewIdRef.current = d[indexRef.current].id;
            }
            setPosition(p);
            haptic.selection(); // a detent as each card crosses the middle
          }
        },
      }),
    [scrollX, interval]
  );

  // The dots follow the scroll too: the deck's position within one round of it.
  const round = useMemo(() => (loop ? Animated.modulo(scrollX, n * interval) : null), [loop, scrollX, n, interval]);

  const addVehicle = useCallback(() => router.push("/vehicle/new"), [router]);

  // The dots follow the finger. Dot k is lit at k × interval; when looping, dot 0 also as the round wraps
  // back to it. Built once per deck (see deckStyle); only under reduce motion do they follow the card in view.
  const litDot = reduceMotion ? index : -1;
  const dotStyles = useMemo(() => {
    const source = (round ?? scrollX) as Animated.Value;
    return Array.from({ length: n }, (_, k) => {
      if (reduceMotion) return { opacity: k === litDot ? 1 : 0.3 };
      const at = k * interval;
      const wraps = !!round && k === 0;
      const inputRange = wraps ? [0, interval, (n - 1) * interval, n * interval] : [at - interval, at, at + interval];
      const lit = wraps ? [1, 0, 0, 1] : [0, 1, 0];
      const lerp = (outputRange: number[]) => source.interpolate({ inputRange, outputRange, extrapolate: "clamp" });
      return { opacity: lerp(lit.map((v) => 0.3 + 0.7 * v)), transform: [{ scale: lerp(lit.map((v) => 1 + 0.35 * v)) }] };
    });
  }, [round, scrollX, n, interval, reduceMotion, litDot]);

  // First load (from the phone's own database, so short): a card-shaped placeholder, not a blank.
  if (isLoading) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background, padding: SIDE }]} accessibilityLabel="Loading" accessibilityRole="progressbar">
        <Skeleton height={48} radius={14} />
        <Skeleton height={420} radius={24} style={{ marginTop: 12 }} />
      </View>
    );
  }

  if (!isLoading && vehicles.length === 0) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <EmptyGarage onAdd={() => router.push("/vehicle/new")} />
      </View>
    );
  }

  // Nothing starred: the deck is empty, so ask for a star instead of showing nothing.
  if (!isLoading && n === 0) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <StarPrompt vehicles={others} />
      </View>
    );
  }


  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      {/* Pull down to sync: the deck swipes sideways, so the pull is free */}
      <ScrollView overScrollMode="never"
        style={styles.screen}
        contentContainerStyle={styles.grow}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={colors.textMuted} colors={[colors.accent]} progressBackgroundColor={colors.card} />}
      >
      {/* The row keeps its place even with no other vehicle: if it came and went, the deck's height would change
          and every card (each looped copy) would be drawn again at the new size, which stalled the screen. */}
      {others.length === 0 ? (
        <View style={[styles.others, { borderColor: "transparent" }]} importantForAccessibility="no-hide-descendants" />
      ) : (
        <Tap
          accessibilityRole="button"
          accessibilityLabel={`${others.length} other vehicles`}
          onPress={() => setOthersOpen(true)}
          style={[styles.others, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <Text style={[styles.othersText, { color: colors.text }]}>{others.length} other {others.length === 1 ? "vehicle" : "vehicles"}</Text>
          <Icon name="chevron" color={colors.textMuted} size={16} />
        </Tap>
      )}

      <View style={styles.area} onLayout={(e) => setAreaHeight(e.nativeEvent.layout.height)}>
        {areaHeight > 0 && n > 0 && (
          <Animated.View style={[styles.deckFx, deckStyle]}>
          <Animated.FlatList overScrollMode="never"
            // A new list only when looping starts or stops or the phone turns. A change in the deck's size keeps it
            // (the effect above moves it to the card in view), so the cards already built stay built.
            key={loop ? `loop-${interval}` : "deck"}
            horizontal
            data={data}
            // Cells see the card in view (DeckCell's `near`); only the two or three whose answer changes re-render.
            extraData={position}
            keyExtractor={(item) => item.key}
            showsHorizontalScrollIndicator={false}
            snapToInterval={snapInterval}
            snapToAlignment="start"
            decelerationRate="fast"
            disableIntervalMomentum
            onScroll={onScroll}
            scrollEventThrottle={16}
            ref={listRef as never}
            onContentSizeChange={(w) => {
              contentWidth.current = w;
            }}
            onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}
            onScrollEndDrag={(e) => {
              // Let go without a fling: no momentum follows, so settle now.
              if (Math.abs(e.nativeEvent.velocity?.x ?? 0) < 0.05) settle(e.nativeEvent.contentOffset.x);
            }}
            {...(loop
              ? {
                  getItemLayout: (_: unknown, i: number) => ({ length: interval, offset: interval * i, index: i }),
                  initialScrollIndex: opening,
                  // The card in view and its neighbours first, then the rest two at a time, so opening the deck isn't
                  // one long frame; once built every copy is kept, so none is built mid-swipe.
                  initialNumToRender: Math.min(n * LOOP_ROUNDS, 3),
                  maxToRenderPerBatch: 2,
                  updateCellsBatchingPeriod: 32,
                  // In screen widths, each side: enough that no card of any copy is ever dropped and rebuilt.
                  windowSize: 2 * n * LOOP_ROUNDS + 1,
                  removeClippedSubviews: false,
                }
              : {})}
            // The trailing space of the last slot replaces the right padding's first GAP.
            contentContainerStyle={{ paddingLeft: sidePad, paddingRight: Math.max(0, sidePad - GAP), paddingTop: 6 }}
            renderItem={({ item, index: i }) => (
              <DeckCell
                item={item}
                interval={interval}
                cardWidth={cardWidth}
                cardHeight={cardHeight}
                ghostWidth={Math.round(width * 0.4)}
                animate={animate}
                scrollX={(round ?? scrollX) as Animated.Value}
                slot={loop ? i % n : i}
                cycle={loop ? n : 0}
                near={!loop || Math.abs(i - position) <= 1}
                onSheet={setSheet}
                beforeUnstar={leaveDeck}
                onAdd={addVehicle}
              />
            )}
          />
          </Animated.View>
        )}
        {several && (
          <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {deck.map((v, k) => (
              <Animated.View key={v.id} style={[styles.dot, { backgroundColor: colors.text }, dotStyles[k]]} />
            ))}
          </View>
        )}
      </View>

      </ScrollView>

      {current && (
        <View style={[styles.bar, { backgroundColor: colors.card, borderTopColor: colors.border }]}>
          <Button label={`Add visit · ${current.make} ${current.model}`} onPress={() => router.push(`/vehicle/${current.id}/add-log`)} />
        </View>
      )}

      <ServicesSheet target={sheet} onClose={() => setSheet(null)} />
      {/* Closes itself once the last vehicle in it has been starred */}
      <OthersSheet vehicles={others} visible={othersOpen && others.length > 0} onClose={() => setOthersOpen(false)} />
    </View>
  );
}

/**
 * One slot of the deck. Memoised with stable props, so a swipe (which changes the card in view, and so the
 * screen) redraws none of the cards. Each slot is exactly one interval wide (the card, then the space after
 * it), so where the list thinks a card is and where it is drawn are the same: snapping and centring line up.
 */
const DeckCell = memo(function DeckCell({
  item, slot, cycle, near, interval, cardWidth, cardHeight, ghostWidth, animate, scrollX, onSheet, beforeUnstar, onAdd,
}: {
  item: DeckItem;
  /** Next to the card in view (or it): must be drawn. */
  near: boolean;
  /** Where the card sits: its index, or when looping its place in one round (scrollX is then that round). */
  slot: number;
  /** Cards in one round when looping, else 0. */
  cycle: number;
  interval: number;
  cardWidth: number;
  cardHeight: number;
  ghostWidth: number;
  animate: boolean;
  scrollX: Animated.Value;
  onSheet: (t: SheetTarget | null) => void;
  beforeUnstar: (commit: () => void) => void;
  onAdd: () => void;
}) {
  const { colors } = useTheme();
  // A card is heavy to draw: on Android every SVG in it (the outline, the icons) is rendered into a bitmap on
  // the main thread and uploaded. After each swipe the deck moves back to the middle round, so only that round
  // and the card on each side of it are ever seen: those are drawn, the other copies only once the card in view
  // comes next to them (`near`), and then kept. A star so draws one card, not three.
  const copy = item.kind === "vehicle" ? item.copy : MIDDLE_ROUND;
  const edge = (copy === MIDDLE_ROUND - 1 && slot === cycle - 1) || (copy === MIDDLE_ROUND + 1 && slot === 0);
  const [built, setBuilt] = useState(copy === MIDDLE_ROUND || edge || near);
  if (near && !built) setBuilt(true);
  const motion = useMemo(() => {
    if (!animate) return null;
    // Looping, the first card is also in view as the round wraps back to 0 (like the first dot).
    const wraps = cycle > 0 && slot === 0;
    const inputRange = wraps ? [0, interval, (cycle - 1) * interval, cycle * interval] : [(slot - 1) * interval, slot * interval, (slot + 1) * interval];
    const near = wraps ? [1, 0, 0, 1] : [0, 1, 0];
    const lerp = (lo: number) => scrollX.interpolate({ inputRange, outputRange: near.map((v) => lo + (1 - lo) * v), extrapolate: "clamp" });
    return { opacity: lerp(0.6), transform: [{ scale: lerp(0.93) }] };
  }, [animate, slot, cycle, interval, scrollX]);
  if (item.kind === "add") {
    return (
      <Tap
        accessibilityRole="button"
        accessibilityLabel="Add vehicle"
        onPress={onAdd}
        style={[styles.ghost, { width: ghostWidth, height: cardHeight, borderColor: colors.border }]}
      >
        <Icon name="add" color={colors.textSecondary} size={24} />
        <Text style={[styles.ghostText, { color: colors.textSecondary }]}>Add vehicle</Text>
      </Tap>
    );
  }
  const card = (
    <View style={{ width: interval }}>
      {built ? (
        <GarageCard vehicle={item.vehicle} width={cardWidth} height={cardHeight} onSheet={onSheet} beforeUnstar={beforeUnstar} />
      ) : (
        // An empty card in its place: what a neighbour peeking in shows for that moment.
        <View style={[styles.pending, { width: cardWidth, height: cardHeight, backgroundColor: colors.card, borderColor: colors.border }]} />
      )}
    </View>
  );
  return motion ? <Animated.View style={motion}>{card}</Animated.View> : card;
});

const styles = StyleSheet.create({
  deckFx: { flex: 1 },
  pending: { borderRadius: 24, borderWidth: 1 },
  screen: { flex: 1 },
  grow: { flexGrow: 1 },
  others: { minHeight: 48, marginHorizontal: SIDE, marginTop: 10, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  othersText: { ...TEXT.button },
  area: { flex: 1, paddingTop: 6 },
  ghost: { borderRadius: 24, borderWidth: 1, borderStyle: "dashed", alignItems: "center", justifyContent: "center", gap: 6 },
  ghostText: { ...TEXT.button },
  dots: { height: 20, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  bar: { padding: 12, paddingHorizontal: SIDE, borderTopWidth: StyleSheet.hairlineWidth },
});

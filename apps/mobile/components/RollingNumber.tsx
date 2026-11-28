// A figure whose digits roll to their new value instead of jumping (each changed digit 100 ms after the
// changed one to its right), so a change reads as a change. Other characters (currency, separators, units)
// just appear. Nothing moves on first show, or under reduce motion, and a figure rolls only once its
// screen is in view. `delay` holds the whole figure back (a panel's figures roll one after another, top
// to bottom, without waiting for each other).
// A figure is what comes before its number ("¥", "CA$"), the number (digits and separators) and what comes
// after ("km"). Only the numbers are lined up, from the right, so one that grows or shrinks ("980 km" →
// "1,234 km") keeps rolling the digits it shares; a new leading digit drops in from above on its turn in the
// cascade, and one that goes slides down and fades on its turn, giving back its width as it goes.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type TextStyle } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { ROLL_STAGGER_MS, rollDelays, splitFigure } from "@carbaddie/core";
import { useIsFocused } from "expo-router";
import { Text } from "@/components/Themed";

const DIGITS = "0123456789";
const ROLL_MS = 420;
const EASE = Easing.out(Easing.cubic);

/** How long after its screen comes back a figure waits before rolling (the screen's arrival). */
const ARRIVE_MS = 400;

type Leaver = { key: string; char: string; delay: number };


export function RollingNumber({ text: next, style, delay = 0 }: { text: string; style?: StyleProp<TextStyle>; delay?: number }) {
  const reduce = useReducedMotion();
  // A change made while the screen is out of sight (a fill-up saved on the screen above) waits: the old
  // figure stays until the screen is back in view, then it rolls, so the user sees it happen.
  const focused = useIsFocused();
  const [seen, setSeen] = useState(next);
  const waiting = useRef(false);
  if (!focused && next !== seen) waiting.current = true;
  const text = waiting.current ? seen : next;
  useEffect(() => {
    if (!waiting.current) {
      if (seen !== next) setSeen(next);
      return;
    }
    if (!focused) return;
    const t = setTimeout(() => {
      waiting.current = false;
      setSeen(next);
    }, ARRIVE_MS);
    return () => clearTimeout(t);
  }, [focused, next, seen]);
  // Margins and padding belong to the whole figure, not to each character: on a digit they would push
  // the rows of its strip apart and the roll would land between two digits.
  const {
    margin, marginTop, marginBottom, marginLeft, marginRight, marginVertical, marginHorizontal, marginStart, marginEnd,
    padding, paddingTop, paddingBottom, paddingLeft, paddingRight, paddingVertical, paddingHorizontal, paddingStart, paddingEnd,
    ...textStyle
  } = StyleSheet.flatten(style) ?? {};
  const box = { margin, marginTop, marginBottom, marginLeft, marginRight, marginVertical, marginHorizontal, marginStart, marginEnd,
    padding, paddingTop, paddingBottom, paddingLeft, paddingRight, paddingVertical, paddingHorizontal, paddingStart, paddingEnd };
  const fontSize = typeof textStyle.fontSize === "number" ? textStyle.fontSize : 16;
  const lineHeight = Math.round(fontSize * 1.3);
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);
  const animate = !reduce && !first.current;

  // Worked out once per change of text: each digit's delay (core rollDelays over the numbers, lined up from
  // the right), which are new (they drop in) and which left (they slide out), all on their turn.
  const last = useRef({ text, delays: [] as number[], fresh: 0, changes: 0 });
  const [leavers, setLeavers] = useState<Leaver[]>([]);
  if (last.current.text !== text) {
    const before = [...splitFigure(last.current.text)[1]];
    const after = [...splitFigure(text)[1]];
    const delays = rollDelays(before.join(""), after.join(""));
    // When there was no number before, nothing is lined up: the new one just appears.
    const fresh = before.length > 0 ? Math.max(0, after.length - before.length) : 0;
    // A new separator drops with the digit to its right.
    for (let i = fresh - 1; i >= 0; i--) if (!DIGITS.includes(after[i])) delays[i] = delays[i + 1] ?? 0;
    const changes = last.current.changes + 1;
    if (animate && after.length > 0 && before.length > after.length) {
      const turn = delays.reduce((m, d) => Math.max(m, d), -ROLL_STAGGER_MS) + ROLL_STAGGER_MS;
      const gone = before.slice(0, before.length - after.length).map((char, j, all) => ({
        key: `x${changes}-${j}`,
        char,
        delay: turn + ROLL_STAGGER_MS * (all.length - 1 - j),
      }));
      setLeavers((l) => [...gone, ...l]);
    }
    last.current = { text, delays, fresh, changes };
  }
  const { delays, fresh } = last.current;
  const drop = (key: string) => setLeavers((l) => l.filter((x) => x.key !== key));
  const [head, number, tail] = splitFigure(text);
  const digits = [...number];
  const plain = (c: string, key: string) => <Text key={key} style={[textStyle, { lineHeight, height: lineHeight }]}>{c}</Text>;
  return (
    <View accessible accessibilityLabel={text} style={[styles.row, box]}>
      {[...head].map((c, i) => plain(c, `h${i}`))}
      {leavers.map((l) => (
        <Leaving key={l.key} delay={delay + l.delay} lineHeight={lineHeight} onDone={() => drop(l.key)}>
          {plain(l.char, "c")}
        </Leaving>
      ))}
      {digits.map((c, i) => {
        const enter = animate && i < fresh;
        const wait = delay + (delays[i] ?? 0);
        const place = digits.length - i;
        if (!DIGITS.includes(c)) {
          return (
            <Arriving key={`s${place}`} enter={enter} delay={wait} lineHeight={lineHeight}>
              {plain(c, "c")}
            </Arriving>
          );
        }
        return (
          <Arriving key={`d${place}`} enter={enter} delay={wait} lineHeight={lineHeight}>
            <Digit digit={Number(c)} delay={wait} still={!animate} lineHeight={lineHeight} style={textStyle} />
          </Arriving>
        );
      })}
      {[...tail].map((c, i) => plain(c, `t${i}`))}
    </View>
  );
}

/** A character new to the figure: drops one row from above and fades in, on its turn. Still otherwise. */
function Arriving({ enter, delay, lineHeight, children }: { enter: boolean; delay: number; lineHeight: number; children: ReactNode }) {
  // Only how it was mounted counts: later changes roll the digit inside.
  const [entering] = useState(enter);
  const p = useSharedValue(entering ? 0 : 1);
  useEffect(() => {
    if (entering) p.value = withDelay(delay, withTiming(1, { duration: ROLL_MS, easing: EASE }));
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (p.value - 1) * lineHeight }] }));
  if (!entering) return <>{children}</>;
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** A character the figure lost: slides down and fades on its turn, folding its width away, then goes. */
function Leaving({ delay, lineHeight, onDone, children }: { delay: number; lineHeight: number; onDone: () => void; children: ReactNode }) {
  const p = useSharedValue(1);
  const width = useSharedValue(-1);
  const started = useRef(false);
  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * lineHeight }],
    ...(width.value >= 0 ? { width: width.value * p.value } : {}),
  }));
  return (
    <Animated.View
      style={[{ height: lineHeight, overflow: "hidden" }, style]}
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => {
        if (started.current) return;
        started.current = true;
        width.value = e.nativeEvent.layout.width;
        p.value = withDelay(delay, withTiming(0, { duration: ROLL_MS, easing: Easing.in(Easing.cubic) }, (done) => {
          if (done) runOnJS(onDone)();
        }));
      }}
    >
      {children}
    </Animated.View>
  );
}

function Digit({ digit, delay, still, lineHeight, style }: { digit: number; delay: number; still: boolean; lineHeight: number; style?: StyleProp<TextStyle> }) {
  const y = useSharedValue(-digit * lineHeight);
  // At rest the digit is plain text, like the characters around it: a moved (transformed) strip is
  // snapped to whole pixels and would sit up to a pixel off their line. The strip shows only while rolling.
  const [rolling, setRolling] = useState(false);
  // Switch to the strip in the same render as the change: set from an effect, one frame would show the
  // new digit as text, then the old one on the strip, before the roll.
  const [prev, setPrev] = useState(digit);
  if (digit !== prev) {
    setPrev(digit);
    if (!still) setRolling(true);
  }
  const shown = useRef(digit);
  // Read when the digit changes; a later render can't restart a roll that is under way.
  const wait = useRef(delay);
  wait.current = delay;
  useEffect(() => {
    const to = -digit * lineHeight;
    if (still || shown.current === digit) {
      shown.current = digit;
      y.value = to;
      return;
    }
    shown.current = digit;
    y.value = withDelay(wait.current, withTiming(to, { duration: ROLL_MS, easing: EASE }, (done) => {
      if (done) runOnJS(setRolling)(false);
    }));
  }, [digit, still, lineHeight, y]);
  const strip = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <View style={{ height: lineHeight, overflow: "hidden" }} importantForAccessibility="no-hide-descendants">
      {/* Also gives the digit its width, so figures stay as wide as their text. */}
      <Text style={[style, { lineHeight, height: lineHeight, opacity: rolling ? 0 : 1 }]}>{digit}</Text>
      {rolling && (
        <Animated.View style={[StyleSheet.absoluteFill, strip]}>
          {[...DIGITS].map((d) => (
            // A fixed height per row, so the strip steps by exactly one row (web text boxes can be taller).
            <Text key={d} style={[style, { lineHeight, height: lineHeight, textAlign: "center" }]}>{d}</Text>
          ))}
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", alignItems: "flex-end" } });

// A figure whose digits roll to their new value instead of jumping (each changed digit 100 ms after the
// changed one to its right), so a change reads as a change. Other characters (currency, separators, units)
// just appear. Nothing moves on first show, or under reduce motion, and a figure rolls only once its
// screen is in view.
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View, type StyleProp, type TextStyle } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { rollDelays } from "@carbaddie/core";
import { useIsFocused } from "expo-router";
import { Text } from "@/components/Themed";

const DIGITS = "0123456789";

/** How long after its screen comes back a figure waits before rolling (the screen's arrival). */
const ARRIVE_MS = 400;

export function RollingNumber({ text: next, style }: { text: string; style?: StyleProp<TextStyle> }) {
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
  const flat = textStyle;
  const fontSize = typeof flat.fontSize === "number" ? flat.fontSize : 16;
  const lineHeight = Math.round(fontSize * 1.3);
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);
  // Delays are worked out once per change of text (core rollDelays: only digits that change count).
  const last = useRef({ text, delays: [] as number[] });
  if (last.current.text !== text) last.current = { text, delays: rollDelays(last.current.text, text) };
  const delays = last.current.delays;
  const chars = [...text];
  return (
    <View accessible accessibilityLabel={text} style={[styles.row, box]}>
      {chars.map((c, i) => {
        if (!DIGITS.includes(c)) {
          return <Text key={`s${i}`} style={[textStyle, { lineHeight, height: lineHeight }]}>{c}</Text>;
        }
        return <Digit key={`d${i}-${chars.length}`} digit={Number(c)} delay={delays[i] ?? 0} still={reduce || first.current} lineHeight={lineHeight} style={textStyle} />;
      })}
    </View>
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
    y.value = withDelay(wait.current, withTiming(to, { duration: 420, easing: Easing.out(Easing.cubic) }, (done) => {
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

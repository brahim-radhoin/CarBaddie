// A figure whose digits roll to their new value instead of jumping (each digit about 100 ms after the
// one to its right), so a change reads as a change. Other characters (currency, separators, units)
// just appear. Nothing moves on first show, or under reduce motion.
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View, type StyleProp, type TextStyle } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { Text } from "@/components/Themed";

const DIGITS = "0123456789";

export function RollingNumber({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  const reduce = useReducedMotion();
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
  const chars = [...text];
  const digitCount = chars.filter((c) => DIGITS.includes(c)).length;
  let seen = 0;
  return (
    <View accessible accessibilityLabel={text} style={[styles.row, box]}>
      {chars.map((c, i) => {
        if (!DIGITS.includes(c)) {
          return <Text key={`s${i}`} style={[textStyle, { lineHeight, height: lineHeight }]}>{c}</Text>;
        }
        // The rightmost digit moves first.
        const fromRight = digitCount - 1 - seen++;
        return <Digit key={`d${i}-${chars.length}`} digit={Number(c)} delay={fromRight * 100} still={reduce || first.current} lineHeight={lineHeight} style={textStyle} />;
      })}
    </View>
  );
}

function Digit({ digit, delay, still, lineHeight, style }: { digit: number; delay: number; still: boolean; lineHeight: number; style?: StyleProp<TextStyle> }) {
  const y = useSharedValue(-digit * lineHeight);
  // At rest the digit is plain text, like the characters around it: a moved (transformed) strip is
  // snapped to whole pixels and would sit up to a pixel off their line. The strip shows only while rolling.
  const [rolling, setRolling] = useState(false);
  const shown = useRef(digit);
  useEffect(() => {
    const to = -digit * lineHeight;
    if (still || shown.current === digit) {
      shown.current = digit;
      y.value = to;
      return;
    }
    shown.current = digit;
    setRolling(true);
    y.value = withDelay(delay, withTiming(to, { duration: 420, easing: Easing.out(Easing.cubic) }, (done) => {
      if (done) runOnJS(setRolling)(false);
    }));
  }, [digit, delay, still, lineHeight, y]);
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

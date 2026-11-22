// The one bottom sheet both Sheet and PickerField use. The backdrop fades while the sheet rises on
// a spring that never overshoots the top; it leaves faster than it came. The grabber and the
// header can be dragged: down follows the finger, up resists (rubber band), and letting go past a
// quarter of the height or with a downward flick closes it, otherwise it springs back.
// Under reduce motion the sheet fades in place. Android back and a backdrop tap close it too.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Modal, PanResponder, Pressable, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useTheme } from "@/src/theme";
import { FADE, SHEET_CLOSE, SHEET_OPEN, SHEET_SNAP_BACK } from "@/src/motion";

export function BottomSheet({
  visible,
  onClose,
  closeLabel = "Close",
  header,
  children,
  style,
}: {
  visible: boolean;
  onClose: () => void;
  /** Spoken name of the backdrop. */
  closeLabel?: string;
  /** Drawn under the grabber and draggable with it (title, search). */
  header?: ReactNode;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const { height: windowHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);

  const progress = useSharedValue(0); // 0 = off screen, 1 = open
  const drag = useSharedValue(0); // px pulled down (negative: pulled up, rubber-banded)
  const sheetHeight = useSharedValue(windowHeight);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Opening waits for the sheet's first layout, so the spring starts from its real height on the
  // first frame instead of jumping when the height arrives. A sheet already on screen (reopened
  // while closing) has its height and turns around at once.
  const laidOut = useRef(false);
  const pendingOpen = useRef(false);
  const open = () => {
    drag.value = 0;
    progress.value = reduce ? withTiming(1, FADE) : withSpring(1, SHEET_OPEN);
  };

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (laidOut.current) open();
      else pendingOpen.current = true;
    } else if (mounted) {
      pendingOpen.current = false;
      progress.value = withTiming(0, reduce ? FADE : SHEET_CLOSE, (finished) => {
        if (finished) runOnJS(unmount)();
      });
    }
    // `mounted` is read, not watched: closing starts from whatever is on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduce]);

  function unmount() {
    laidOut.current = false;
    setMounted(false);
  }

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          drag.value = g.dy > 0 ? g.dy : -Math.sqrt(-g.dy) * 4;
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > sheetHeight.value * 0.25 || g.vy > 0.8) onCloseRef.current();
          else drag.value = withSpring(0, SHEET_SNAP_BACK);
        },
        onPanResponderTerminate: () => {
          drag.value = withSpring(0, SHEET_SNAP_BACK);
        },
      }),
    [drag, sheetHeight],
  );

  const backdropStyle = useAnimatedStyle(() => {
    const pulled = Math.max(0, drag.value) / Math.max(1, sheetHeight.value);
    return { opacity: progress.value * (1 - pulled) };
  });
  const sheetStyle = useAnimatedStyle(() =>
    reduce
      ? { opacity: progress.value }
      : { transform: [{ translateY: (1 - progress.value) * (sheetHeight.value + 40) + drag.value }] },
  );

  if (!mounted) return null;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" automaticOffset style={styles.fill}>
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel} />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          onLayout={(e) => {
            sheetHeight.value = e.nativeEvent.layout.height;
            laidOut.current = true;
            if (pendingOpen.current) {
              pendingOpen.current = false;
              open();
            }
          }}
          style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }, style, sheetStyle]}
        >
          <View {...pan.panHandlers} style={styles.handleArea}>
            <View style={[styles.grabber, { backgroundColor: colors.border }]} />
            {header}
          </View>
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { maxHeight: "78%", borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderBottomWidth: 0, paddingHorizontal: 16 },
  handleArea: { paddingTop: 8 },
  grabber: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, marginBottom: 8 },
});

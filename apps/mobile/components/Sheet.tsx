import type { ReactNode } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/Themed";
import { Button } from "@/components/Controls";
import { BottomSheet } from "@/components/BottomSheet";
import { useTheme, TEXT } from "@/src/theme";

/**
 * A bottom sheet with a title and a Close button. Content scrolls when it is long, and the sheet
 * rises above the keyboard when a field in it is focused. Motion and dragging: BottomSheet.
 */
export function Sheet({ visible, title, subtitle, onClose, children }: { visible: boolean; title: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      style={{ paddingBottom: insets.bottom + 12 }}
      header={
        <>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{title}</Text>
          {subtitle ? <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</Text> : null}
        </>
      }
    >
      <ScrollView overScrollMode="never" keyboardShouldPersistTaps="handled" style={styles.body}>{children}</ScrollView>
      <Button label="Close" variant="outline" onPress={onClose} style={styles.close} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  title: { ...TEXT.heading },
  subtitle: { ...TEXT.caption, marginTop: 2 },
  body: { marginTop: 8, flexGrow: 0 },
  close: { marginTop: 12 },
});

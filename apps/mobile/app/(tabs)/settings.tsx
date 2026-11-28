// Settings: the five groups, one row each, every row opening its own page (components/SettingsGroup.tsx).
// Each row says where that group stands now, so the list answers most questions without opening anything;
// a sync problem shows here, not only on the Sync page.
import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Constants from "expo-constants";
import { useFocusEffect, useRouter } from "expo-router";
import { ACCENTS, VOLUME_UNIT_NAME } from "@carbaddie/core";
import { Tap } from "@/components/Tap";
import { Icon } from "@/components/Controls";
import { Text } from "@/components/Themed";
import { SETTINGS_GROUPS, type SettingsGroupId } from "@/components/SettingsGroup";
import { TEXT, figures, useTheme } from "@/src/theme";
import { useAppearance } from "@/src/appearance";
import { useUnits } from "@/src/hooks/useUnits";
import { useServiceTypes, useVehicles } from "@/src/hooks/useDatabase";
import { addSyncListener, getGoogleDriveStatus, type GoogleDriveStatus } from "@/src/services/googleDrive";

const MODE_NAME = { system: "Follows the phone", light: "Light", dark: "Dark" } as const;

export default function SettingsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const units = useUnits();
  const { mode, accent } = useAppearance();
  const { data: vehicles = [] } = useVehicles();
  const { data: serviceTypes = [] } = useServiceTypes();
  const logs = vehicles.reduce((n, v) => n + (v.maintenance_logs?.length ?? 0), 0);

  const [drive, setDrive] = useState<GoogleDriveStatus | null>(null);
  const refresh = useCallback(() => {
    getGoogleDriveStatus().then(setDrive).catch(() => undefined);
  }, []);
  useFocusEffect(refresh);
  useEffect(() => addSyncListener(refresh), [refresh]);

  const syncLine = !drive
    ? ""
    : !drive.isConnected
      ? "Off. Sign in to sync between devices"
      : drive.lastSyncTime
        ? `${drive.email || "Google Drive"} · last synced ${new Date(drive.lastSyncTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
        : drive.email || "Google Drive";

  const summary: Record<SettingsGroupId, string> = {
    sync: syncLine,
    preferences: `${units.unit} · ${units.currency} · ${VOLUME_UNIT_NAME[units.volumeUnit]} · fuel prices · reminders`,
    appearance: `${MODE_NAME[mode]} · ${ACCENTS.find((a) => a.id === accent)?.label ?? ""} accent · the deck`,
    data: `${vehicles.length} ${vehicles.length === 1 ? "vehicle" : "vehicles"}, ${logs} service ${logs === 1 ? "log" : "logs"}, ${serviceTypes.length} service types · export, import`,
    danger: "Wipe the garage on this phone",
  };

  return (
    <ScrollView overScrollMode="never" style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {SETTINGS_GROUPS.map((g, i) => {
          const problem = g.id === "sync" ? drive?.problem : undefined;
          return (
            <Tap
              key={g.id}
              scale={0.98}
              accessibilityRole="button"
              accessibilityLabel={`${g.title}, ${problem?.text ?? summary[g.id]}`}
              onPress={() => router.push({ pathname: "/settings/[group]", params: { group: g.id } })}
              style={[styles.row, i > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }]}
            >
              <View style={styles.flex}>
                <Text style={[styles.title, { color: g.id === "danger" ? colors.danger : colors.text }]}>{g.title}</Text>
                {problem ? (
                  <View style={styles.problem}>
                    <View style={[styles.dot, { backgroundColor: problem.kind === "failed" ? colors.danger : colors.warn }]} />
                    <Text style={[styles.caption, styles.flex, { color: colors.text }]}>{problem.text}</Text>
                  </View>
                ) : summary[g.id] ? (
                  <Text style={[styles.caption, figures, { color: colors.textSecondary }]}>{summary[g.id]}</Text>
                ) : null}
              </View>
              <Icon name="chevron" color={colors.textMuted} size={18} />
            </Tap>
          );
        })}
      </View>
      <Text style={[styles.footer, { color: colors.textMuted }]}>Car Buddy {Constants.expoConfig?.version ?? ""}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  card: { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  row: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  flex: { flex: 1 },
  title: { ...TEXT.button },
  caption: { ...TEXT.caption, marginTop: 2 },
  problem: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 2 },
  footer: { ...TEXT.label, textAlign: "center", marginTop: 16 },
});

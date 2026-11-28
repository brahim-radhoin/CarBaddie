// One group of Settings on its own page, opened from the Settings tab.
import { Stack, useLocalSearchParams } from "expo-router";
import { SETTINGS_GROUPS, SettingsGroup, type SettingsGroupId } from "@/components/SettingsGroup";

export default function SettingsGroupScreen() {
  const { group } = useLocalSearchParams<{ group: string }>();
  const found = SETTINGS_GROUPS.find((g) => g.id === group) ?? SETTINGS_GROUPS[0];
  return (
    <>
      <Stack.Screen options={{ title: found.title }} />
      <SettingsGroup group={found.id as SettingsGroupId} />
    </>
  );
}

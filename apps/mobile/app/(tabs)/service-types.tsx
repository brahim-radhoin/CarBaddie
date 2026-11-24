import { StyleSheet, SectionList, View, Alert, Pressable } from "react-native";
import { Tap } from "@/components/Tap";
import { searchServiceTypes, serviceTypeSummary } from "@carbaddie/core";
import { haptic } from "@/src/haptics";
import { IconButton, Icon } from "@/components/Controls";
import { useRouter } from "expo-router";
import { useTheme, type Palette, TEXT } from "@/src/theme";
import { useServiceTypes, useDeleteServiceType } from "@/src/hooks/useDatabase";
import { confirmRestoreDefaults, restoredMessage, restoreDefaultServiceTypes } from "@/src/db/seed";
import { useQueryClient } from "@tanstack/react-query";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { Text, TextInput } from "@/components/Themed";
import type { ServiceTypeRead } from "@/src/types";
import { useUnits } from "@/src/hooks/useUnits";

export default function ServiceTypesScreen() {
  const queryClient = useQueryClient();
  const [isSeeding, setIsSeeding] = useState(false);
  const [search, setSearch] = useState("");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const units = useUnits();

  const handleSeedDefaults = () =>
    confirmRestoreDefaults(async () => {
      try {
        setIsSeeding(true);
        const count = await restoreDefaultServiceTypes();
        queryClient.invalidateQueries();
        Alert.alert("Default service types", restoredMessage(count));
      } catch (e: any) {
        Alert.alert("Error", e.message ?? "Failed to restore the default service types.");
      } finally {
        setIsSeeding(false);
      }
    });

  const { colors } = useTheme();


  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const { data: serviceTypes = [], isLoading } = useServiceTypes();
  const deleteMutation = useDeleteServiceType();

  // Grouped by the part of the vehicle (the parts the outline shows); the search matches a name or a
  // part ("brakes" lists Wheels and brakes), as in the pickers. A part can be folded away; a search
  // opens every part so nothing it found is hidden.
  const groups = useMemo(() => searchServiceTypes(serviceTypes, search), [serviceTypes, search]);
  const searching = search.trim().length > 0;
  const sections = useMemo(
    () => groups.map((g) => ({ key: g.zone, title: g.label, count: g.types.length, data: !searching && collapsed.has(g.zone) ? [] : g.types })),
    [groups, collapsed, searching]
  );
  const toggle = (zone: string) => {
    haptic.selection();
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(zone)) next.delete(zone); else next.add(zone);
      return next;
    });
  };
  const shownCount = groups.reduce((n, g) => n + g.types.length, 0);

  const handleDelete = (id: string, name: string) => {
    Alert.alert("Delete service type", `Delete "${name}"? Existing logs will keep their records.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteMutation.mutate(id) },
    ]);
  };

  const open = useCallback((id: string) => router.push(`/service-type/${id}/edit`), [router]);
  // handleDelete reads only stable things (the mutation's mutate), so a ref keeps the row props stable.
  const deleteRef = useRef(handleDelete);
  deleteRef.current = handleDelete;
  const askDelete = useCallback((id: string, name: string) => deleteRef.current(id, name), []);
  const renderServiceType = useCallback(
    ({ item, index, section }: { item: ServiceTypeRead; index: number; section: { data: readonly ServiceTypeRead[] } }) => (
      <ServiceTypeRow
        item={item}
        first={index === 0}
        last={index === section.data.length - 1}
        summary={serviceTypeSummary(item, units.distance)}
        styles={styles}
        colors={colors}
        onOpen={open}
        onDelete={askDelete}
      />
    ),
    [units.distance, styles, colors, open, askDelete],
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Search Header */}
      <View style={styles.searchContainer}>
        <TextInput
          style={[styles.searchInput, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
          value={search}
          onChangeText={setSearch}
          placeholder="Search by name or part"
          accessibilityLabel="Search service types by name or part of the vehicle"
          placeholderTextColor={colors.textMuted}
        />
        {search.length > 0 && (
          <IconButton name="close" label="Clear search" onPress={() => setSearch("")} style={styles.clearSearchBtn} />
        )}
      </View>

      <SectionList overScrollMode="never"
        sections={sections}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderServiceType}
        renderSectionHeader={({ section }) => {
          const folded = !searching && collapsed.has(section.key);
          return (
            <Pressable
              onPress={() => toggle(section.key)}
              disabled={searching}
              style={[styles.sectionHeader, { backgroundColor: colors.background }]}
              accessibilityRole="button"
              accessibilityState={{ expanded: !folded }}
              accessibilityLabel={`${section.title}, ${section.count} service types`}
            >
              <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{section.title}</Text>
              <Text style={[styles.sectionCount, { color: colors.textMuted }]}>{section.count}</Text>
              {!searching && (
                <View style={{ marginLeft: "auto", transform: [{ rotate: folded ? "-90deg" : "0deg" }] }}>
                  <Icon name="chevronDown" color={colors.textMuted} size={18} />
                </View>
              )}
            </Pressable>
          );
        }}
        // Not sticky: a sticky header is redrawn over the rows on every scrolled frame (and the pickers,
        // which scroll smoothly, have none).
        stickySectionHeadersEnabled={false}
        initialNumToRender={14}
        maxToRenderPerBatch={14}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          searching && serviceTypes.length > 0 ? (
            <View style={styles.listHeader}>
              <Text style={[styles.countText, { color: colors.textMuted }]}>
                {shownCount} of {serviceTypes.length} service types
              </Text>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          !isLoading ? (
            <View style={styles.empty}>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {search ? "No service types found" : "No service types"}
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                {search
                  ? "Try searching for a different service name."
                  : "Create custom service types or load the 25 standard automotive service types."}
              </Text>
              {!search && (
                <Tap accessibilityRole="button"
                  style={[styles.seedBtn, { backgroundColor: colors.primary }]}
                  onPress={handleSeedDefaults}
                  disabled={isSeeding}
                  activeOpacity={0.8}
                >
                  <Text style={styles.seedBtnText}>
                    {isSeeding ? "Restoring" : "Restore default service types"}
                  </Text>
                </Tap>
              )}
            </View>
          ) : undefined
        }
      />
      <Tap accessibilityRole="button" accessibilityLabel="Add service type"
        style={[styles.fab, { backgroundColor: colors.primary }]}
        onPress={() => router.push("/service-type/new")}
        activeOpacity={0.8}
      >
        <Icon name="add" color={colors.onPrimary} size={24} />
      </Tap>
    </View>
  );
}

/** One row; memoised, so a search keystroke or a fold redraws only the rows that changed. */
const ServiceTypeRow = memo(function ServiceTypeRow({
  item, first, last, summary, styles, colors, onOpen, onDelete,
}: {
  item: ServiceTypeRead;
  first: boolean;
  last: boolean;
  summary: string;
  styles: ReturnType<typeof makeStyles>;
  colors: Palette;
  onOpen: (id: string) => void;
  onDelete: (id: string, name: string) => void;
}) {
  return (
    <Tap accessibilityRole="button"
      accessibilityHint="Opens this service type. Long press to delete it"
      // A plain card background with hairline separators, like the pickers: rows with borders on some
      // sides only and rounded ends were very slow to draw on Android while scrolling.
      style={[
        styles.row,
        { backgroundColor: colors.card },
        first && styles.rowFirst,
        last && styles.rowLast,
        !first && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
      ]}
      onPress={() => onOpen(item.id)}
      onLongPress={() => onDelete(item.id, item.name)}
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>{item.name}</Text>
        <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>{summary}</Text>
      </View>
      <Icon name="chevron" color={colors.textMuted} size={16} />
    </Tap>
  );
});

const makeStyles = (colors: Palette) => StyleSheet.create({
  container: { flex: 1 },
  searchContainer: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, position: "relative" },
  searchInput: { ...TEXT.input, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, },
  clearSearchBtn: { position: "absolute", right: 16, top: 14 },
  list: { padding: 16, paddingTop: 6, paddingBottom: 90 },
  listHeader: { marginBottom: 8, paddingHorizontal: 2 },
  countText: { ...TEXT.label },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, paddingTop: 6, paddingHorizontal: 2 },
  // Quiet group headers (as in grouped lists on iOS), so the rows lead.
  sectionTitle: { ...TEXT.label },
  sectionCount: { ...TEXT.label },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingHorizontal: 14, paddingVertical: 8 },
  rowFirst: { borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  rowLast: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12, marginBottom: 4 },
  name: { ...TEXT.heading },
  meta: { ...TEXT.label, marginTop: 2 },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  empty: { alignItems: "center", justifyContent: "center", paddingTop: 80 },
  emptyTitle: { ...TEXT.heading, marginBottom: 6 },
  emptySubtitle: { ...TEXT.caption, textAlign: "center", maxWidth: 280 },
  seedBtn: { marginTop: 16, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 },
  seedBtnText: { ...TEXT.button, color: colors.onPrimary, },
});

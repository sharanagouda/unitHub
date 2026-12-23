import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { todayIST } from '@domain/dates';
import { formatMoney } from '@domain/money';
import {
  isNewListing,
  listingCities,
  listingHeadline,
  pageOf,
  reportLevel,
  visibleListings,
  type VacancyListing,
} from '@domain/vacancyListing';
import { liveVacancyListings } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { Badge } from '@ui/components/Badge';
import { EmptyState } from '@ui/components/EmptyState';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { Screen } from '@ui/components/Screen';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';
import { TextField } from '@ui/components/TextField';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';
import { availableText, reportedText, reportTint } from './listingText';

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? theme.colors.primary : theme.colors.surface,
          borderColor: selected ? theme.colors.primary : theme.colors.border,
        },
      ]}
    >
      <ThemedText variant="label" style={{ color: selected ? theme.colors.onPrimary : theme.colors.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/**
 * One listing, kept short: headline, rent, when it's free, and a warning if
 * others reported it — the card tints light red, red, then deep red with
 * each report. Tap for the full details, contact and map (FindHomeDetailScreen).
 */
function ListingCard({ listing, mine, onPress }: { listing: VacancyListing; mine: boolean; onPress: () => void }) {
  const theme = useTheme();
  const t = useT();
  const today = todayIST();
  const level = reportLevel(listing);
  const tint = reportTint(theme, level);
  const headline = listingHeadline(listing);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={headline}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: tint?.bg ?? theme.colors.surface,
          borderColor: tint?.border ?? theme.colors.border,
          borderLeftWidth: tint ? 4 : StyleSheet.hairlineWidth,
          padding: theme.spacing.sm,
          marginBottom: theme.spacing.sm,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <View style={styles.headRow}>
        <ThemedText variant="label" numberOfLines={1} style={styles.flex}>
          {headline}
        </ThemedText>
        {isNewListing(listing, today) ? <Badge label={t('findHome.new')} tone="success" /> : null}
        {mine ? <Badge label={t('findHome.yourListing')} tone="credit" /> : null}
      </View>
      <View style={[styles.headRow, styles.gapTop]}>
        <ThemedText variant="subtitle">{t('findHome.perMonth', { amount: formatMoney(listing.rentPaise) })}</ThemedText>
        <ThemedText variant="muted" numberOfLines={1} style={styles.flex}>
          {`· ${availableText(t, listing, today)}`}
        </ThemedText>
        <ThemedText variant="muted">›</ThemedText>
      </View>
      {level > 0 ? (
        <ThemedText variant="label" style={{ ...styles.gapTop, color: theme.colors.danger }}>
          {reportedText(t, listing.reportedBy.length)}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  const theme = useTheme();
  const t = useT();
  const link = (label: string, target: number, disabled: boolean) => (
    <Pressable
      onPress={() => onPage(target)}
      disabled={disabled}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={{ padding: theme.spacing.xs }}
    >
      <ThemedText variant="label" style={{ color: disabled ? theme.colors.textMuted : theme.colors.primary }}>
        {label}
      </ThemedText>
    </Pressable>
  );
  return (
    <View style={[styles.pager, { gap: theme.spacing.md, paddingVertical: theme.spacing.sm }]}>
      {link(t('common.prev'), page - 1, page === 0)}
      <ThemedText variant="muted">{t('findHome.page', { page: page + 1, pages })}</ThemedText>
      {link(t('common.next'), page + 1, page === pages - 1)}
    </View>
  );
}

/**
 * "Find a home": vacant houses owners chose to list (@domain/vacancyListing),
 * for anyone signed in — a tenant looking to move, or someone who joined
 * just to search. Filtered by city and a search on the device, newest
 * first, LISTINGS_PAGE_SIZE to a page.
 */
export function FindHomeScreen({ uid, onOpen }: { uid: string; onOpen: (listing: VacancyListing) => void }) {
  const theme = useTheme();
  const t = useT();
  const today = todayIST();
  const { data, loading, error, fromCache } = useCollection(useMemo(() => liveVacancyListings(today), [today]));
  const [city, setCity] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  if (loading && data.length === 0) return <CenteredMessage text={t('findHome.loading')} />;
  if (error) return <CenteredMessage text={t('findHome.loadError', { error: error.message })} />;

  const cities = listingCities(data, today);
  const shown = visibleListings(data, { today, viewerId: uid, cityKey: city, search });
  const current = pageOf(shown, page);

  function filterCity(key: string | undefined) {
    setCity(key);
    setPage(0);
  }
  function goToPage(p: number) {
    setPage(p);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />
      <TextField label={t('findHome.search')} value={search} onChangeText={v => {
          setSearch(v);
          setPage(0);
        }} placeholder={t('findHome.searchPlaceholder')} />
      {cities.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.chipScroll, { marginBottom: theme.spacing.md }]}>
          <View style={[styles.chipRow, { gap: theme.spacing.xs }]}>
            <Chip label={t('findHome.allCities')} selected={city === undefined} onPress={() => filterCity(undefined)} />
            {cities.map(([key, label]) => (
              <Chip key={key} label={label} selected={city === key} onPress={() => filterCity(key)} />
            ))}
          </View>
        </ScrollView>
      ) : null}
      {shown.length === 0 ? (
        <EmptyState
          title={search || city ? t('findHome.noMatches') : t('findHome.noHomes')}
          message={
            search || city
              ? t('findHome.noMatchesHint')
              : t('findHome.noHomesHint')
          }
        />
      ) : (
        <ScreenScrollView ref={scrollRef} bleedTop={false}>
          {current.items.map(l => (
            <ListingCard key={l.id} listing={l} mine={l.ownerId === uid} onPress={() => onOpen(l)} />
          ))}
          {current.pages > 1 ? <Pager page={current.page} pages={current.pages} onPage={goToPage} /> : null}
        </ScreenScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  gapTop: { marginTop: 2 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  pager: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  chipScroll: { flexGrow: 0 },
  chipRow: { flexDirection: 'row', alignItems: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
});

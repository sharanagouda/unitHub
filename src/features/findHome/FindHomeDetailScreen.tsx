import { useMemo } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import { todayIST } from '@domain/dates';
import { formatMoney } from '@domain/money';
import {
  isLive,
  isNewListing,
  listingHeadline,
  listingMapUrl,
  REPORT_HIDE_AT,
  reportLevel,
  type VacancyListing,
} from '@domain/vacancyListing';
import { vacancyListingDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { reportVacancyListing } from '@data/vacancyListings';
import { reportError } from '@lib/crashReporting';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { Badge } from '@ui/components/Badge';
import { Card } from '@ui/components/Card';
import { OfflineBanner } from '@ui/components/OfflineBanner';
import { Screen } from '@ui/components/Screen';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT, type StringKey } from '@i18n';
import { availableText, reportedText, reportTint, whatsAppNumber } from './listingText';

const FURNISHING_KEY = { unfurnished: 'findHome.unfurnished', semi: 'findHome.semiFurnished', full: 'findHome.fullyFurnished' } as const satisfies Record<VacancyListing['furnishing'], StringKey>;
const PREFERRED_KEY = { family: 'findHome.familyPreferred', bachelors: 'findHome.bachelorsPreferred' } as const satisfies Record<Exclude<VacancyListing['preferred'], 'any'>, StringKey>;

/**
 * One "Find a home" listing in full: rent, deposit and details, address and
 * map if the owner shared them, their note, and Call / WhatsApp / Report.
 * Live from Firestore, so a listing that's taken (the owner added a tenant),
 * withdrawn, expired or reported away shows as no longer listed.
 */
export function FindHomeDetailScreen({ uid, listingId, onDone }: { uid: string; listingId: string; onDone: () => void }) {
  const theme = useTheme();
  const t = useT();
  const today = todayIST();
  const { data, loading, error, fromCache } = useDoc(useMemo(() => vacancyListingDocRef(listingId), [listingId]));

  if (loading && !data) return <CenteredMessage text={t('common.loading')} />;
  if (error) return <CenteredMessage text={t('findHome.detailLoadError', { error: error.message })} />;
  const found = data as VacancyListing | null;
  if (
    !found ||
    !isLive(found, today) ||
    (found.ownerId !== uid && (found.reportedBy.length >= REPORT_HIDE_AT || found.reportedBy.includes(uid)))
  ) {
    return <CenteredMessage text={t('findHome.gone')} />;
  }
  const listing: VacancyListing = found;
  const mine = listing.ownerId === uid;

  const headline = listingHeadline(listing);
  const level = reportLevel(listing);
  const tint = reportTint(theme, level);
  const details = [
    listing.depositPaise > 0 ? t('findHome.deposit', { amount: formatMoney(listing.depositPaise) }) : undefined,
    t(FURNISHING_KEY[listing.furnishing]),
    listing.preferred !== 'any' ? t(PREFERRED_KEY[listing.preferred]) : undefined,
    listing.floorLabel ? t('findHome.floor', { floor: listing.floorLabel }) : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
  const where = listing.locality || listing.city;
  const mapUrl = listingMapUrl(listing);

  function call() {
    Linking.openURL(`tel:${listing.contactPhone.replace(/[^\d+]/g, '')}`).catch(() => {});
  }
  function whatsApp() {
    const hi = listing.contactName ? t('findHome.waHiName', { name: listing.contactName }) : t('findHome.waHi');
    const text = t('findHome.waMessage', { hi, title: listing.title, where });
    Linking.openURL(`https://wa.me/${whatsAppNumber(listing.contactPhone)}?text=${encodeURIComponent(text)}`).catch(() =>
      Alert.alert(t('findHome.waError'), t('findHome.waErrorBody')),
    );
  }
  function report() {
    Alert.alert(
      t('findHome.reportTitle'),
      t('findHome.reportBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('findHome.report'),
          style: 'destructive',
          onPress: () => {
            reportVacancyListing(listing.id, uid)
              .then(onDone)
              .catch(err => {
                reportError(err, 'report listing');
                Alert.alert(t('findHome.reportError'), t('findHome.reportErrorBody'));
              });
          },
        },
      ],
    );
  }

  return (
    <Screen>
      <OfflineBanner visible={fromCache} />
      <ScreenScrollView>
        <Card style={tint ? { ...styles.reported, backgroundColor: tint.bg, borderColor: tint.border } : {}}>
          <View style={styles.headRow}>
            <ThemedText variant="subtitle" style={styles.flex}>
              {headline}
            </ThemedText>
            {isNewListing(listing, today) ? <Badge label={t('findHome.new')} tone="success" /> : null}
            {mine ? <Badge label={t('findHome.yourListing')} tone="credit" /> : null}
          </View>
          {level > 0 ? (
            <ThemedText variant="label" style={{ color: theme.colors.danger, marginTop: theme.spacing.xs }}>
              {reportedText(t, listing.reportedBy.length)}
            </ThemedText>
          ) : null}
          <ThemedText variant="title" style={{ marginTop: theme.spacing.xs }}>
            {t('findHome.perMonth', { amount: formatMoney(listing.rentPaise) })}
          </ThemedText>
          {details ? <ThemedText variant="body">{details}</ThemedText> : null}
          <ThemedText variant="muted">{availableText(t, listing, today)}</ThemedText>
          {listing.addressLine ? <ThemedText variant="body">{listing.addressLine}</ThemedText> : null}
          {mapUrl ? (
            <Pressable
              onPress={() => Linking.openURL(mapUrl).catch(() => {})}
              accessibilityRole="link"
              accessibilityLabel={t('findHome.openMapsLabel', { name: headline })}
              style={[styles.mapLink, { paddingVertical: theme.spacing.xs }]}
            >
              <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                {t('findHome.openMaps')}
              </ThemedText>
            </Pressable>
          ) : null}
          {listing.note ? (
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {listing.note}
            </ThemedText>
          ) : null}
          <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
            {t('findHome.contact', { contact: [listing.contactName, listing.contactPhone].filter(Boolean).join(', ') })}
          </ThemedText>
        </Card>
        {mine ? null : (
          <>
            <View style={[styles.actions, { gap: theme.spacing.sm }]}>
              <View style={styles.flex}>
                <ThemedButton title={t('findHome.call')} onPress={call} />
              </View>
              <View style={styles.flex}>
                <ThemedButton title={t('findHome.whatsApp')} variant="secondary" onPress={whatsApp} />
              </View>
            </View>
            <Pressable
              onPress={report}
              accessibilityRole="button"
              accessibilityLabel={t('findHome.reportLabel', { name: headline })}
              style={[styles.reportLink, { paddingVertical: theme.spacing.sm, marginTop: theme.spacing.xs }]}
            >
              <ThemedText variant="label" style={{ color: theme.colors.textMuted }}>
                {t('findHome.report')}
              </ThemedText>
            </Pressable>
          </>
        )}
      </ScreenScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row' },
  reported: { borderLeftWidth: 4 },
  mapLink: { alignSelf: 'flex-start' },
  reportLink: { alignSelf: 'flex-end' },
});

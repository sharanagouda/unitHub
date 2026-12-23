import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';
import RNShare from 'react-native-share';
import Clipboard from '@react-native-clipboard/clipboard';
import { asUnitId, asUserId } from '@domain/ids';
import { formatCalendarDate, todayIST, type CalendarDate } from '@domain/dates';
import { cityKeyOf, expiryFrom, isLive, isMapLink, REPORT_HIDE_AT } from '@domain/vacancyListing';
import { rupees } from '@domain/money';
import {
  formatVacancyMessage,
  type Furnishing,
  type PreferredTenants,
} from '@domain/export/vacancy';
import { floorDocRef, propertyDocRef, tenanciesByOwner, unitDocRef, userDocRef, vacancyListingDocRef } from '@data/refs';
import { removeVacancyListing, saveVacancyListing } from '@data/vacancyListings';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { reportError } from '@lib/crashReporting';
import { formatIndianPhone } from '@lib/authErrors';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDigits } from '@ui/sanitizeInput';
import { Card } from '@ui/components/Card';
import { DateField } from '@ui/components/DateField';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { PhotoPicker, type PickedPhoto } from '@ui/components/PhotoPicker';
import { Screen } from '@ui/components/Screen';
import { SegmentedControl } from '@ui/components/SegmentedControl';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT, type StringKey } from '@i18n';

interface Props {
  route: { params: { unitId: string } };
  uid: string;
}

const FURNISHING_KEY: Record<Furnishing, StringKey> = { unfurnished: 'vacancy.none', semi: 'vacancy.semi', full: 'vacancy.full' };
const PREFERRED_KEY: Record<PreferredTenants, StringKey> = { any: 'vacancy.anyone', family: 'vacancy.family', bachelors: 'vacancy.bachelors' };

/** Whole rupees as typed, or undefined when empty. */
function toPaise(text: string) {
  const n = Number(text);
  return text && Number.isFinite(n) && n > 0 ? rupees(n) : undefined;
}

/**
 * "Share vacancy": a ready-to-post message (WhatsApp groups, Facebook,
 * OLX) for a vacant unit, plus optional photos picked from the gallery.
 * Prefilled from what the app already knows — the unit's type and floor,
 * the property's city, and the last tenant's rent and deposit as a
 * starting point — all editable. Nothing here is stored: photos go
 * straight into the share sheet, and only the locality (never the full
 * address) goes into the message.
 */
export function ShareVacancyScreen({ route, uid }: Props) {
  const theme = useTheme();
  const t = useT();
  const furnishingOptions = (Object.keys(FURNISHING_KEY) as Furnishing[]).map(value => ({ value, label: t(FURNISHING_KEY[value]) }));
  const preferredOptions = (Object.keys(PREFERRED_KEY) as PreferredTenants[]).map(value => ({ value, label: t(PREFERRED_KEY[value]) }));
  const unitId = useMemo(() => asUnitId(route.params.unitId), [route.params.unitId]);
  const ownerId = useMemo(() => asUserId(uid), [uid]);

  const { data: unit } = useDoc(useMemo(() => unitDocRef(unitId), [unitId]));
  const floorId = unit?.floorId;
  const propertyId = unit?.propertyId;
  const { data: floor } = useDoc(useMemo(() => (floorId ? floorDocRef(floorId) : null), [floorId]));
  const { data: property } = useDoc(useMemo(() => (propertyId ? propertyDocRef(propertyId) : null), [propertyId]));
  const { data: me } = useDoc(useMemo(() => userDocRef(ownerId), [ownerId]));
  const { data: tenancies } = useCollection(useMemo(() => tenanciesByOwner(ownerId), [ownerId]));
  const { data: listing } = useDoc(useMemo(() => vacancyListingDocRef(unitId), [unitId]));

  // The most recent tenancy on this unit — its last rent and deposit are
  // the natural asking price for the next tenant.
  const previous = useMemo(
    () =>
      tenancies
        .filter(tn => tn.unitId === unitId)
        .sort((a, b) => (a.moveInDate < b.moveInDate ? 1 : -1))[0],
    [tenancies, unitId],
  );
  const suggestedRent = previous?.rentRevisions.at(-1)?.rentPaise;
  const suggestedDeposit = previous?.depositPaise;
  const myPhone = me?.phone ?? me?.recoveryPhone;

  // null = untouched: show the prefill. Once edited, the owner's text wins.
  const [rent, setRent] = useState<string | null>(null);
  const [deposit, setDeposit] = useState<string | null>(null);
  const [locality, setLocality] = useState('');
  const [availableFrom, setAvailableFrom] = useState<string>(todayIST());
  const [furnishing, setFurnishing] = useState<Furnishing>('unfurnished');
  const [preferred, setPreferred] = useState<PreferredTenants>('any');
  const [note, setNote] = useState('');
  const [contactName, setContactName] = useState<string | null>(null);
  const [contactPhone, setContactPhone] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showAddress, setShowAddress] = useState(false);
  const [shareMap, setShareMap] = useState(false);
  const [mapLink, setMapLink] = useState('');
  const [listingBusy, setListingBusy] = useState(false);
  const [listingError, setListingError] = useState<string | null>(null);

  // Already listed: start from what's published, once.
  const prefilled = useRef(false);
  useEffect(() => {
    if (!listing || prefilled.current) return;
    prefilled.current = true;
    setRent(String(Math.round(listing.rentPaise / 100)));
    setDeposit(listing.depositPaise > 0 ? String(Math.round(listing.depositPaise / 100)) : '');
    setLocality(listing.locality);
    setAvailableFrom(listing.availableFrom);
    setFurnishing(listing.furnishing);
    setPreferred(listing.preferred);
    setNote(listing.note);
    setContactName(listing.contactName);
    setContactPhone(listing.contactPhone);
    setShowAddress(listing.addressLine !== '');
    setShareMap(!!listing.mapUrl);
    setMapLink(listing.mapUrl ?? '');
  }, [listing]);

  const rentText = rent ?? (suggestedRent ? String(Math.round(suggestedRent / 100)) : '');
  const depositText = deposit ?? (suggestedDeposit ? String(Math.round(suggestedDeposit / 100)) : '');
  const nameText = contactName ?? me?.name ?? '';
  const phoneText = contactPhone ?? (myPhone ? formatIndianPhone(myPhone) : '');

  const message = formatVacancyMessage({
    ...(unit?.bhkType ? { bhkType: unit.bhkType } : {}),
    locality,
    ...(property?.city ? { city: property.city } : {}),
    ...(floor?.label ? { floorLabel: floor.label } : {}),
    ...(toPaise(rentText) ? { rentPaise: toPaise(rentText)! } : {}),
    ...(toPaise(depositText) ? { depositPaise: toPaise(depositText)! } : {}),
    ...(availableFrom ? { availableFrom: availableFrom as CalendarDate } : {}),
    today: todayIST(),
    furnishing,
    preferred,
    note,
    contactName: nameText,
    contactPhone: phoneText,
  });

  const today = todayIST();
  const listed = listing && isLive(listing, today) ? listing : null;
  const listingRent = toPaise(rentText);
  const mapOk = !shareMap || isMapLink(mapLink);
  const canList = mapOk && !!listingRent && !!property && !!unit && phoneText.trim() !== '' && !listingBusy;

  async function handleList() {
    if (!listingRent || !property || !unit) return;
    setListingBusy(true);
    setListingError(null);
    try {
      await saveVacancyListing(
        {
          id: unitId,
          ownerId,
          unitId,
          propertyId: property.id,
          title: unit.bhkType?.trim() || 'House',
          locality: locality.trim(),
          city: property.city.trim(),
          cityKey: cityKeyOf(property.city),
          addressLine: showAddress ? property.addressLine.trim().slice(0, 200) : '',
          mapUrl: shareMap ? mapLink.trim() : '',
          floorLabel: floor?.label ?? '',
          rentPaise: listingRent,
          depositPaise: toPaise(depositText) ?? rupees(0),
          availableFrom: (availableFrom || today) as CalendarDate,
          furnishing,
          preferred,
          note: note.trim(),
          contactName: nameText.trim(),
          contactPhone: phoneText.trim(),
          listedOn: listing?.listedOn ?? today,
          expiresOn: expiryFrom(today),
        },
        listing?.reportedBy ?? [],
      );
    } catch (err) {
      reportError(err, 'list vacancy');
      setListingError(t('vacancy.publishError'));
    } finally {
      setListingBusy(false);
    }
  }

  function handleUnlist() {
    Alert.alert(t('vacancy.removeTitle'), t('vacancy.removeBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('vacancy.remove'),
        style: 'destructive',
        onPress: () => {
          setListingBusy(true);
          removeVacancyListing(unitId)
            .catch(err => {
              reportError(err, 'unlist vacancy');
              setListingError(t('vacancy.removeError'));
            })
            .finally(() => setListingBusy(false));
        },
      },
    ]);
  }

  async function handleShare() {
    setError(null);
    // Facebook and Instagram drop text another app pre-fills, so the message
    // is on the clipboard too, ready to paste into the post.
    Clipboard.setString(message);
    try {
      await RNShare.open({
        title: t('vacancy.shareTitle'),
        message,
        ...(photos.length > 0 ? { urls: photos.map(p => p.uri), type: 'image/*' } : {}),
        failOnCancel: false,
      });
    } catch (err) {
      reportError(err, 'share vacancy');
      setError(t('vacancy.shareError'));
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {t('vacancy.intro')}
        </ThemedText>

        <TextField
          label={t('vacancy.locality')}
          value={locality}
          onChangeText={setLocality}
          placeholder={t('vacancy.localityPlaceholder')}
          maxLength={60}
        />
        <TextField
          label={t('vacancy.rent')}
          value={rentText}
          onChangeText={text => setRent(sanitizeDigits(text))}
          keyboardType="number-pad"
          maxLength={8}
        />
        <TextField
          label={t('vacancy.deposit')}
          value={depositText}
          onChangeText={text => setDeposit(sanitizeDigits(text))}
          keyboardType="number-pad"
          maxLength={9}
        />
        <DateField label={t('vacancy.available')} value={availableFrom} onChangeText={setAvailableFrom} />

        <ThemedText variant="label" style={styles.groupLabel}>
          {t('vacancy.furnishing')}
        </ThemedText>
        <SegmentedControl options={furnishingOptions} value={furnishing} onChange={setFurnishing} />
        <ThemedText variant="label" style={styles.groupLabel}>
          {t('vacancy.preferred')}
        </ThemedText>
        <SegmentedControl options={preferredOptions} value={preferred} onChange={setPreferred} />

        <TextField
          label={t('vacancy.note')}
          value={note}
          onChangeText={setNote}
          placeholder={t('vacancy.notePlaceholder')}
          maxLength={300}
          style={{ marginTop: theme.spacing.md }}
        />
        <TextField label={t('vacancy.contactName')} value={nameText} onChangeText={setContactName} maxLength={40} />
        <TextField
          label={t('vacancy.contactPhone')}
          value={phoneText}
          onChangeText={setContactPhone}
          keyboardType="phone-pad"
          maxLength={20}
        />

        <ThemedText variant="label" style={styles.groupLabel}>
          {t('vacancy.photos')}
        </ThemedText>
        <PhotoPicker photos={photos} onChange={setPhotos} />

        <ThemedText variant="label" style={styles.groupLabel}>
          {t('vacancy.preview')}
        </ThemedText>
        <Card>
          <ThemedText variant="body">
            {message}
          </ThemedText>
        </Card>

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}
        <View style={{ marginTop: theme.spacing.lg }}>
          <ThemedButton title={t('vacancy.shareTitle')} onPress={handleShare} />
          <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
            {t('vacancy.shareCopied')}
          </ThemedText>
        </View>

        {/* Public listing: the same details, in the app's "Find a home" tab. */}
        <ThemedText variant="subtitle" style={{ marginTop: theme.spacing.xl, marginBottom: theme.spacing.sm }}>
          {t('vacancy.findHome')}
        </ThemedText>
        <Card style={{ marginBottom: theme.spacing.lg }}>
          <ThemedText variant="muted" style={{ marginBottom: theme.spacing.sm }}>
            {listed
              ? t('vacancy.listedUntil', { date: formatCalendarDate(listed.expiresOn) })
              : t('vacancy.listHint')}
          </ThemedText>
          {listed && listed.reportedBy.length > 0 ? (
            <ThemedText variant="error" style={{ marginBottom: theme.spacing.sm }}>
              {listed.reportedBy.length >= REPORT_HIDE_AT
                ? t('vacancy.hidden', { n: listed.reportedBy.length })
                : listed.reportedBy.length === 1
                  ? t('vacancy.reportedOne')
                  : t('vacancy.reportedMany', { n: listed.reportedBy.length })}
            </ThemedText>
          ) : null}
          <View style={[styles.switchRow, { marginBottom: theme.spacing.sm }]}>
            <View style={styles.switchText}>
              <ThemedText variant="body">{t('vacancy.showAddress')}</ThemedText>
              <ThemedText variant="muted">
                {showAddress && property ? property.addressLine : t('vacancy.addressOff')}
              </ThemedText>
            </View>
            <Switch
              value={showAddress}
              onValueChange={setShowAddress}
              accessibilityLabel={t('vacancy.showAddress')}
              trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
            />
          </View>
          <View style={[styles.switchRow, { marginBottom: theme.spacing.sm }]}>
            <View style={styles.switchText}>
              <ThemedText variant="body">{t('vacancy.shareMap')}</ThemedText>
              <ThemedText variant="muted">{shareMap ? t('vacancy.mapHint') : t('vacancy.shareMapOff')}</ThemedText>
            </View>
            <Switch
              value={shareMap}
              onValueChange={setShareMap}
              accessibilityLabel={t('vacancy.shareMap')}
              trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
            />
          </View>
          {shareMap ? (
            <>
              <TextField
                label={t('vacancy.mapLink')}
                value={mapLink}
                onChangeText={setMapLink}
                placeholder="https://maps.app.goo.gl/…"
                autoCapitalize="none"
                keyboardType="url"
                maxLength={300}
              />
              {mapLink.trim() && !mapOk ? (
                <ThemedText variant="error" style={{ marginBottom: theme.spacing.sm }}>
                  {t('vacancy.mapLinkInvalid')}
                </ThemedText>
              ) : null}
            </>
          ) : null}
          {listingError ? (
            <ThemedText variant="error" style={{ marginBottom: theme.spacing.sm }}>
              {listingError}
            </ThemedText>
          ) : null}
          <ThemedButton
            title={listingBusy ? t('common.saving') : listed ? t('vacancy.update') : t('vacancy.list')}
            onPress={handleList}
            disabled={!canList}
          />
          {!listingRent ? (
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
              {t('vacancy.needRent')}
            </ThemedText>
          ) : null}
          {listing ? (
            <View style={{ marginTop: theme.spacing.sm }}>
              <ThemedButton title={t('vacancy.removeListing')} variant="secondary" onPress={handleUnlist} disabled={listingBusy} />
            </View>
          ) : null}
        </Card>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  groupLabel: { marginTop: 16, marginBottom: 6 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  switchText: { flex: 1 },
});

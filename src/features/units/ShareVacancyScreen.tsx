import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import RNShare from 'react-native-share';
import { asUnitId, asUserId } from '@domain/ids';
import { todayIST, type CalendarDate } from '@domain/dates';
import { rupees } from '@domain/money';
import {
  FURNISHING_LABEL,
  PREFERRED_LABEL,
  formatVacancyMessage,
  type Furnishing,
  type PreferredTenants,
} from '@domain/export/vacancy';
import { floorDocRef, propertyDocRef, tenanciesByOwner, unitDocRef, userDocRef } from '@data/refs';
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

interface Props {
  route: { params: { unitId: string } };
  uid: string;
}

const FURNISHING_OPTIONS = (Object.keys(FURNISHING_LABEL) as Furnishing[]).map(value => ({
  value,
  label: value === 'unfurnished' ? 'None' : value === 'semi' ? 'Semi' : 'Full',
}));
const PREFERRED_OPTIONS = (Object.keys(PREFERRED_LABEL) as PreferredTenants[]).map(value => ({
  value,
  label: PREFERRED_LABEL[value],
}));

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
  const unitId = useMemo(() => asUnitId(route.params.unitId), [route.params.unitId]);
  const ownerId = useMemo(() => asUserId(uid), [uid]);

  const { data: unit } = useDoc(useMemo(() => unitDocRef(unitId), [unitId]));
  const floorId = unit?.floorId;
  const propertyId = unit?.propertyId;
  const { data: floor } = useDoc(useMemo(() => (floorId ? floorDocRef(floorId) : null), [floorId]));
  const { data: property } = useDoc(useMemo(() => (propertyId ? propertyDocRef(propertyId) : null), [propertyId]));
  const { data: me } = useDoc(useMemo(() => userDocRef(ownerId), [ownerId]));
  const { data: tenancies } = useCollection(useMemo(() => tenanciesByOwner(ownerId), [ownerId]));

  // The most recent tenancy on this unit — its last rent and deposit are
  // the natural asking price for the next tenant.
  const previous = useMemo(
    () =>
      tenancies
        .filter(t => t.unitId === unitId)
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

  async function handleShare() {
    setError(null);
    try {
      await RNShare.open({
        title: 'Share vacancy',
        message,
        ...(photos.length > 0 ? { urls: photos.map(p => p.uri), type: 'image/*' } : {}),
        failOnCancel: false,
      });
    } catch (err) {
      reportError(err, 'share vacancy');
      setError('Could not open the share sheet. Try again.');
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          A ready-to-post message for WhatsApp groups, Facebook or OLX. Only the area is shared — never the full address.
        </ThemedText>

        <TextField
          label="Area / locality"
          value={locality}
          onChangeText={setLocality}
          placeholder="e.g. Jayanagar 4th Block"
          maxLength={60}
        />
        <TextField
          label="Rent per month (₹)"
          value={rentText}
          onChangeText={t => setRent(sanitizeDigits(t))}
          keyboardType="number-pad"
          maxLength={8}
        />
        <TextField
          label="Deposit (₹)"
          value={depositText}
          onChangeText={t => setDeposit(sanitizeDigits(t))}
          keyboardType="number-pad"
          maxLength={9}
        />
        <DateField label="Available from" value={availableFrom} onChangeText={setAvailableFrom} />

        <ThemedText variant="label" style={styles.groupLabel}>
          Furnishing
        </ThemedText>
        <SegmentedControl options={FURNISHING_OPTIONS} value={furnishing} onChange={setFurnishing} />
        <ThemedText variant="label" style={styles.groupLabel}>
          Preferred tenants
        </ThemedText>
        <SegmentedControl options={PREFERRED_OPTIONS} value={preferred} onChange={setPreferred} />

        <TextField
          label="Note (optional)"
          value={note}
          onChangeText={setNote}
          placeholder="Parking, water, nearby…"
          maxLength={300}
          style={{ marginTop: theme.spacing.md }}
        />
        <TextField label="Contact name" value={nameText} onChangeText={setContactName} maxLength={40} />
        <TextField
          label="Contact phone"
          value={phoneText}
          onChangeText={setContactPhone}
          keyboardType="phone-pad"
          maxLength={20}
        />

        <ThemedText variant="label" style={styles.groupLabel}>
          Photos (optional)
        </ThemedText>
        <PhotoPicker photos={photos} onChange={setPhotos} />

        <ThemedText variant="label" style={styles.groupLabel}>
          Preview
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
        <View style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.lg }}>
          <ThemedButton title="Share vacancy" onPress={handleShare} />
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  groupLabel: { marginTop: 16, marginBottom: 6 },
});

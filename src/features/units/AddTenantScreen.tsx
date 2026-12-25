import { useLayoutEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRentCollection } from '@data/hooks/useRentCollection';

import { serverTimestamp, Timestamp, doc } from '@react-native-firebase/firestore';
import { asTenancyId, asUnitId, asUserId } from '@domain/ids';
import { addDays, calendarDate, todayIST, toPeriodKey } from '@domain/dates';
import { rupees } from '@domain/money';
import { floorDocRef, newBatch, tenanciesCol, unitDocRef, userDocRef, vacancyListingDocRef } from '@data/refs';
import { ownerProfileOf } from '@data/ownerProfile';
import { chargeToFirestore, newChargeId } from '@data/saveCharges';
import { useDoc } from '@data/hooks/useDoc';
import { authInstance } from '@lib/auth';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDecimal, sanitizeDigits } from '@ui/sanitizeInput';
import { unitLabel } from '@ui/unitLabel';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { DateField } from '@ui/components/DateField';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { Icon } from '@ui/components/Icon';
import { useT } from '@i18n';

// Loose on purpose: only route.params and navigation.goBack() are ever
// read, so there's no need to couple this to the full Units stack's
// param-list type.
interface Props {
  route: { params: { unitId: string; forceEnded?: boolean } };
  navigation: { goBack: () => void; setOptions: (options: { title: string }) => void };
}

const COUNTRY_CODE = '+91';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RETENTION_DAYS = 365;

/**
 * Reached two ways (see FloorListScreen.tsx's FloorsAccordion): tapping a
 * vacant unit (forceEnded absent — the common case, a brand-new active
 * tenant), or the secondary "+" on an already-occupied unit (forceEnded:
 * true — backfilling a past tenant's history alongside the current one).
 * No invite is sent here — that stays a separate, deliberate action on the
 * tenancy once it exists.
 */
export function AddTenantScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const t = useT();
  const forceEnded = route.params.forceEnded ?? false;
  const unitId = useMemo(() => asUnitId(route.params.unitId), [route.params.unitId]);
  // Copied onto the tenancy so the tenant sees the same rent month.
  const rentCollection = useRentCollection(authInstance().currentUser?.uid ?? '');
  // Name, phone, PAN and UPI ID go onto the tenancy for the tenant (DECISIONS #30).
  const signedInUid = authInstance().currentUser?.uid;
  const { data: ownerUser } = useDoc(
    useMemo(() => (signedInUid ? userDocRef(asUserId(signedInUid)) : null), [signedInUid]),
  );

  useLayoutEffect(() => {
    navigation.setOptions({ title: forceEnded ? t('tenantForm.addPastTitle') : t('tenantForm.addTitle') });
  }, [navigation, forceEnded, t]);

  // Additive-only, same precedent as LedgerScreen's unit/meter fetches:
  // prefills the unit-type field below with whatever's already set, but
  // never gates this screen's own loading — a unit this form is reachable
  // for always already exists.
  const { data: unit } = useDoc(useMemo(() => unitDocRef(unitId), [unitId]));
  // Additive-only too — just for the floor line below, so whichever path
  // got you here (the dashboard's quick action, or a specific floor's own
  // "+" row) you can confirm you're on the unit you meant.
  const { data: floor } = useDoc(useMemo(() => (unit?.floorId ? floorDocRef(unit.floorId) : null), [unit?.floorId]));

  const [tenantName, setTenantName] = useState('');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [moveInDate, setMoveInDate] = useState(todayIST() as string);
  const [moveOutDate, setMoveOutDate] = useState('');
  const [agreementEnd, setAgreementEnd] = useState('');
  const [bhkType, setBhkType] = useState<string | null>(null);
  const [dueDay, setDueDay] = useState('5');
  const [rent, setRent] = useState('');
  const [deposit, setDeposit] = useState('');
  // Agreed monthly charges on top of rent (@domain/rent/charges), from the
  // move-in month. None when, e.g., water is included in the rent.
  const [charges, setCharges] = useState<{ key: string; label: string; amount: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayBhkType = bhkType ?? unit?.bhkType ?? '';

  const dueDayNum = Number(dueDay);
  const rentNum = Number(rent);
  const depositNum = Number(deposit);
  const moveOutEntered = moveOutDate.trim().length > 0;
  const moveOutValid = !moveOutEntered || (DATE_RE.test(moveOutDate) && moveOutDate >= moveInDate);
  const canSubmit =
    tenantName.trim().length > 0 &&
    phoneDigits.length === 10 &&
    DATE_RE.test(moveInDate) &&
    Number.isInteger(dueDayNum) &&
    dueDayNum >= 1 &&
    dueDayNum <= 31 &&
    rentNum > 0 &&
    Number.isFinite(depositNum) &&
    depositNum >= 0 &&
    moveOutValid &&
    charges.every(c => c.label.trim().length > 0 && Number(c.amount) > 0) &&
    (!forceEnded || moveOutEntered) &&
    !saving;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const ownerUid = authInstance().currentUser?.uid;
      if (!ownerUid) throw new Error(t('common.notSignedIn'));

      const batch = newBatch();
      const ref = doc(tenanciesCol());
      const moveIn = calendarDate(moveInDate);
      const ended = moveOutEntered;
      const moveOut = ended ? calendarDate(moveOutDate) : null;
      const accessExpiresAt = moveOut
        ? Timestamp.fromDate(new Date(addDays(moveOut, RETENTION_DAYS)))
        : null;
      batch.set(ref, {
        id: asTenancyId(ref.id),
        ownerId: asUserId(ownerUid),
        unitId,
        tenantUserId: null,
        tenantName: tenantName.trim(),
        tenantPhone: `${COUNTRY_CODE}${phoneDigits}`,
        moveInDate: moveIn,
        moveOutDate: moveOut,
        status: ended ? 'ended' : 'active',
        rentRevisions: [{ effectiveFrom: moveIn, rentPaise: rupees(rentNum) }],
        dueDay: dueDayNum,
        depositPaise: rupees(depositNum),
        cycle: 'calendar-month',
        proration: 'full-month',
        rentCollection,
        ...ownerProfileOf(ownerUser),
        agreementEndDate: agreementEnd ? calendarDate(agreementEnd) : null,
        ...(charges.length > 0
          ? {
              charges: charges.map(c =>
                chargeToFirestore({
                  id: newChargeId(),
                  label: c.label.trim(),
                  amountPaise: rupees(Number(c.amount)),
                  fromKey: toPeriodKey(moveIn),
                }),
              ),
            }
          : {}),
        createdAt: serverTimestamp(),
        inviteToken: null,
        inviteSentAt: null,
        claimedAt: null,
        accessExpiresAt,
      });

      // Only ever sets a non-blank type here — never clears one the owner
      // leaves blank, since a blank field means "unchanged", not "remove".
      const trimmedBhk = displayBhkType.trim();
      if (trimmedBhk && trimmedBhk !== unit?.bhkType) {
        batch.update(unitDocRef(unitId), { bhkType: trimmedBhk });
      }

      // Let — no longer vacant, so it comes off "Find a home" (a no-op when
      // it was never listed).
      batch.delete(vacancyListingDocRef(unitId));

      await batch.commit();
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('tenantForm.addError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {unit ? (
          <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
            {`${floor ? `${floor.label} · ` : ''}${t('tenantForm.unitLine', { label: unitLabel(unit) })}`}
          </ThemedText>
        ) : null}

        <TextField label={t('tenantForm.name')} value={tenantName} onChangeText={setTenantName} placeholder={t('tenantForm.namePlaceholder')} />

        <TextField
          label={t('tenantForm.phone')}
          value={phoneDigits}
          onChangeText={text => setPhoneDigits(text.replace(/\D/g, '').slice(0, 10))}
          keyboardType="number-pad"
          maxLength={10}
          placeholder="98765 43210"
          prefix={
            <ThemedText variant="body" style={{ marginRight: theme.spacing.sm }}>
              {COUNTRY_CODE}
            </ThemedText>
          }
        />

        <DateField label={t('tenantForm.moveIn')} value={moveInDate} onChangeText={setMoveInDate} />

        <DateField
          label={forceEnded ? t('tenantForm.moveOut') : t('tenantForm.moveOutOptional')}
          value={moveOutDate}
          onChangeText={setMoveOutDate}
        />

        <TextField
          label={t('tenantForm.unitType')}
          value={displayBhkType}
          onChangeText={setBhkType}
          placeholder="2 BHK"
        />

        <TextField
          label={t('tenantForm.dueDay')}
          value={dueDay}
          onChangeText={text => setDueDay(sanitizeDigits(text))}
          keyboardType="number-pad"
          maxLength={2}
        />

        <TextField
          label={t('tenantForm.rent')}
          value={rent}
          onChangeText={text => setRent(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="18000"
        />

        <TextField
          label={t('tenantForm.deposit')}
          value={deposit}
          onChangeText={text => setDeposit(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="54000"
        />

        <ThemedText variant="label" style={{ marginTop: theme.spacing.sm, marginBottom: theme.spacing.xs }}>
          {t('tenantForm.charges')}
        </ThemedText>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.sm }}>
          {t('tenantForm.chargesHint')}
        </ThemedText>
        {charges.map((c, i) => (
          <View key={c.key} style={[styles.chargeRow, { gap: theme.spacing.sm }]}>
            <View style={styles.chargeLabel}>
              <TextField
                label={t('tenantForm.charge')}
                value={c.label}
                onChangeText={text => setCharges(prev => prev.map((x, j) => (j === i ? { ...x, label: text } : x)))}
                placeholder={t('charges.maintenance')}
              />
            </View>
            <View style={styles.chargeAmount}>
              <TextField
                label={t('tenantForm.perMonth')}
                value={c.amount}
                onChangeText={text =>
                  setCharges(prev => prev.map((x, j) => (j === i ? { ...x, amount: sanitizeDecimal(text) } : x)))
                }
                keyboardType="decimal-pad"
                placeholder="500"
              />
            </View>
            <Pressable
              onPress={() => setCharges(prev => prev.filter((_, j) => j !== i))}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('tenantForm.removeCharge', { label: c.label || t('tenantForm.chargeWord') })}
              style={styles.chargeRemove}
            >
              <ThemedText variant="subtitle" style={{ color: theme.colors.textMuted }}>
                ×
              </ThemedText>
            </Pressable>
          </View>
        ))}
        <View style={[styles.chargeRow, { gap: theme.spacing.md, marginBottom: theme.spacing.md }]}>
          {(['charges.maintenance', 'charges.water', 'tenantForm.other'] as const).map(l => (
            <Pressable
              key={l}
              onPress={() =>
                setCharges(prev => [...prev, { key: `${l}-${prev.length}-${Date.now()}`, label: l === 'tenantForm.other' ? '' : t(l), amount: '' }])
              }
              hitSlop={8}
              accessibilityRole="button"
              style={styles.addCharge}
            >
              <Icon name="add" size={16} color={theme.colors.primary} />
              <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                {t(l)}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        {/* Home reminds the owner a month before it ends. */}
        <DateField label={t('tenantForm.agreementEnds')} value={agreementEnd} onChangeText={setAgreementEnd} />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton
          title={saving ? t('common.saving') : t('tenantForm.save')}
          onPress={handleSave}
          disabled={!canSubmit}
        />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chargeRow: { flexDirection: 'row', alignItems: 'center' },
  chargeLabel: { flex: 3 },
  chargeAmount: { flex: 2 },
  chargeRemove: { paddingTop: 12 },
  addCharge: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});

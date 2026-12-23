import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet } from 'react-native';
import { deleteDoc, doc, getDocs, query, serverTimestamp, setDoc, where } from '@react-native-firebase/firestore';
import { calendarDate, todayIST } from '@domain/dates';
import { asUserId } from '@domain/ids';
import { rupees } from '@domain/money';
import { isValidPan, sanitizePan } from '@domain/pan';
import { myRentalDocRef, myRentalsCol, myRentPaymentsCol } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import type { MyRentalDoc } from '@data/schemas/myRent';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDecimal } from '@ui/sanitizeInput';
import { DateField } from '@ui/components/DateField';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';

interface Props {
  uid: string;
  rentalId?: string;
  navigation: { goBack: () => void; popToTop?: () => void };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const COUNTRY_CODE = '+91';

/** Add (or, with `rentalId`, edit) a place the owner rents themselves. */
export function AddMyRentalScreen({ uid, rentalId, navigation }: Props) {
  const ref = useMemo(() => (rentalId ? myRentalDocRef(rentalId) : null), [rentalId]);
  const { data: existing, loading } = useDoc(ref);
  const t = useT();
  if (rentalId && loading && !existing) return <CenteredMessage text={t('common.loading')} />;
  return <RentalForm key={existing?.id ?? 'new'} uid={uid} existing={existing ?? undefined} navigation={navigation} />;
}

function RentalForm({
  uid,
  existing,
  navigation,
}: {
  uid: string;
  existing: MyRentalDoc | undefined;
  navigation: Props['navigation'];
}) {
  const theme = useTheme();
  const t = useT();
  const [landlordName, setLandlordName] = useState(existing?.landlordName ?? '');
  const [phone, setPhone] = useState(existing?.landlordPhone?.replace(/^\+91/, '') ?? '');
  const [pan, setPan] = useState(existing?.landlordPan ?? '');
  const [address, setAddress] = useState(existing?.address ?? '');
  const [rent, setRent] = useState(existing ? String(existing.rentPaise / 100) : '');
  const [startDate, setStartDate] = useState<string>(existing?.startDate ?? todayIST());
  const [dueDay, setDueDay] = useState(existing ? String(existing.dueDay) : '5');
  const [endDate, setEndDate] = useState<string>(existing?.endDate ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rentNum = Number(rent);
  const dueNum = Number(dueDay);
  const phoneOk = phone === '' || phone.length === 10;
  const panOk = pan === '' || isValidPan(pan);
  const endOk = endDate === '' || (DATE_RE.test(endDate) && endDate >= startDate);
  const canSave =
    landlordName.trim() !== '' &&
    address.trim() !== '' &&
    rentNum > 0 &&
    DATE_RE.test(startDate) &&
    Number.isInteger(dueNum) &&
    dueNum >= 1 &&
    dueNum <= 31 &&
    phoneOk &&
    panOk &&
    endOk &&
    !saving;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      const fields = {
        landlordName: landlordName.trim(),
        address: address.trim(),
        rentPaise: rupees(rentNum),
        startDate: calendarDate(startDate),
        dueDay: dueNum,
        ...(phone ? { landlordPhone: `${COUNTRY_CODE}${phone}` } : {}),
        ...(pan ? { landlordPan: pan } : {}),
        ...(endDate ? { endDate: calendarDate(endDate) } : {}),
      };
      if (existing) {
        // Rewrite the whole doc so cleared optional fields really go away.
        await setDoc(myRentalDocRef(existing.id), {
          id: existing.id,
          userId: existing.userId,
          createdAt: existing.createdAt,
          ...fields,
        });
      } else {
        const ref = doc(myRentalsCol());
        await setDoc(ref, { id: ref.id, userId: asUserId(uid), createdAt: serverTimestamp(), ...fields });
      }
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('myRent.saveError'));
      setSaving(false);
    }
  }

  function confirmDelete() {
    if (!existing) return;
    Alert.alert(t('myRent.deleteTitle'), t('myRent.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            const snap = await getDocs(
              query(myRentPaymentsCol(), where('userId', '==', uid), where('rentalId', '==', existing.id)),
            );
            await Promise.all(snap.docs.map(d => deleteDoc(d.ref)));
            await deleteDoc(myRentalDocRef(existing.id));
            (navigation.popToTop ?? navigation.goBack)();
          } catch (err) {
            setError(err instanceof Error ? err.message : t('myRent.deleteError'));
          }
        },
      },
    ]);
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextField label={t('myRent.landlordName')} value={landlordName} onChangeText={setLandlordName} placeholder="P Saraswathamma" />
        <TextField
          label={t('myRent.landlordPhone')}
          value={phone}
          onChangeText={text => setPhone(text.replace(/\D/g, '').slice(0, 10))}
          keyboardType="number-pad"
          maxLength={10}
          placeholder="98765 43210"
          prefix={<ThemedText variant="body" style={{ marginRight: theme.spacing.sm }}>{COUNTRY_CODE}</ThemedText>}
          {...(phoneOk ? {} : { error: t('myRent.phoneError') })}
        />
        <TextField
          label={t('myRent.pan')}
          value={pan}
          onChangeText={text => setPan(sanitizePan(text))}
          autoCapitalize="characters"
          maxLength={10}
          placeholder="ABCDE1234F"
          {...(panOk ? {} : { error: t('myRent.panError') })}
        />
        <TextField label={t('myRent.address')} value={address} onChangeText={setAddress} placeholder="749, Sainagar road, Bangalore 562107" />
        <TextField
          label={t('myRent.rent')}
          value={rent}
          onChangeText={text => setRent(sanitizeDecimal(text))}
          keyboardType="decimal-pad"
          placeholder="7000"
        />
        <DateField label={t('myRent.since')} value={startDate} onChangeText={setStartDate} />
        <TextField
          label={t('myRent.dueDay')}
          value={dueDay}
          onChangeText={text => setDueDay(text.replace(/\D/g, '').slice(0, 2))}
          keyboardType="number-pad"
          maxLength={2}
          placeholder="5"
        />
        {existing ? (
          <DateField label={t('myRent.movedOut')} value={endDate} onChangeText={setEndDate} />
        ) : null}

        {error ? (
          <ThemedText variant="error" style={{ marginBottom: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? t('common.saving') : existing ? t('myRent.saveChanges') : t('myRent.add')} onPress={handleSave} disabled={!canSave} />

        {existing ? (
          <Pressable onPress={confirmDelete} hitSlop={8} style={{ ...styles.center, marginTop: theme.spacing.lg }}>
            <ThemedText variant="label" style={{ color: theme.colors.danger }}>
              {t('myRent.delete')}
            </ThemedText>
          </Pressable>
        ) : null}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignSelf: 'center' },
});

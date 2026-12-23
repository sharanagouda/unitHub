import { useState } from 'react';

import { doc, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import { asPropertyId, asUserId } from '@domain/ids';
import { propertiesCol } from '@data/refs';
import { authInstance } from '@lib/auth';
import { useTheme } from '@ui/ThemeProvider';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';

// Loose on purpose, same precedent as AddTenantScreen/AddExpenseScreen:
// this screen only ever calls navigation.goBack().
interface Props {
  navigation: { goBack: () => void };
}

export function AddPropertyScreen({ navigation }: Props) {
  const theme = useTheme();
  const t = useT();
  const [name, setName] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = name.trim().length > 0 && addressLine.trim().length > 0 && city.trim().length > 0 && !saving;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const ownerUid = authInstance().currentUser?.uid;
      if (!ownerUid) throw new Error(t('common.notSignedIn'));

      const ref = doc(propertiesCol());
      await setDoc(ref, {
        id: asPropertyId(ref.id),
        ownerId: asUserId(ownerUid),
        name: name.trim(),
        addressLine: addressLine.trim(),
        city: city.trim(),
        status: 'active',
        createdAt: serverTimestamp(),
      });
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('form.propertyError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextField label={t('form.propertyName')} value={name} onChangeText={setName} placeholder="Shanti Residency" />
        <TextField label={t('form.address')} value={addressLine} onChangeText={setAddressLine} placeholder="12 MG Road" />
        <TextField label={t('form.city')} value={city} onChangeText={setCity} placeholder="Bengaluru" />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? t('common.saving') : t('form.saveProperty')} onPress={handleSave} disabled={!canSubmit} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

import { useState } from 'react';

import { doc, setDoc } from '@react-native-firebase/firestore';
import { asFloorId, asPropertyId, asUserId } from '@domain/ids';
import { floorsCol } from '@data/refs';
import { authInstance } from '@lib/auth';
import { useTheme } from '@ui/ThemeProvider';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';

interface Props {
  route: { params: { propertyId: string } };
  navigation: { goBack: () => void };
}

export function AddFloorScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = label.trim().length > 0 && !saving;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const ownerUid = authInstance().currentUser?.uid;
      if (!ownerUid) throw new Error('Not signed in.');

      const ref = doc(floorsCol());
      await setDoc(ref, {
        id: asFloorId(ref.id),
        ownerId: asUserId(ownerUid),
        propertyId: asPropertyId(route.params.propertyId),
        label: label.trim(),
        status: 'active',
      });
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the floor. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextField label="Floor label" value={label} onChangeText={setLabel} placeholder="Ground Floor" />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? 'Saving…' : 'Save floor'} onPress={handleSave} disabled={!canSubmit} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

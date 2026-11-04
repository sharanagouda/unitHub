import { useState } from 'react';
import { ScrollView } from 'react-native';
import { doc } from '@react-native-firebase/firestore';
import { asFloorId, asMeterId, asPropertyId, asUnitId, asUserId } from '@domain/ids';
import { metersCol, newBatch, unitsCol } from '@data/refs';
import { authInstance } from '@lib/auth';
import { useTheme } from '@ui/ThemeProvider';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';

interface Props {
  route: { params: { propertyId: string; floorId: string } };
  navigation: { goBack: () => void };
}

/**
 * Meter number is optional and simple by design — one inline field here,
 * no separate meter-management screens. When filled in, this silently
 * creates the linked meters/{id} doc alongside the unit, in one atomic
 * batch (newBatch(), @data/refs) so the two can never half-succeed and
 * leave an orphaned meter with nothing pointing at it.
 */
export function AddUnitScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const [label, setLabel] = useState('');
  const [bhkType, setBhkType] = useState('');
  const [meterNumber, setMeterNumber] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = label.trim().length > 0 && !saving;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const ownerUid = authInstance().currentUser?.uid;
      if (!ownerUid) throw new Error('Not signed in.');

      const batch = newBatch();
      const unitRef = doc(unitsCol());
      const trimmedMeter = meterNumber.trim();
      const trimmedBhk = bhkType.trim();

      let meterId = null;
      if (trimmedMeter) {
        const meterRef = doc(metersCol());
        meterId = asMeterId(meterRef.id);
        batch.set(meterRef, {
          id: meterId,
          ownerId: asUserId(ownerUid),
          propertyId: asPropertyId(route.params.propertyId),
          rrNumber: trimmedMeter,
          status: 'active',
        });
      }

      batch.set(unitRef, {
        id: asUnitId(unitRef.id),
        ownerId: asUserId(ownerUid),
        propertyId: asPropertyId(route.params.propertyId),
        floorId: asFloorId(route.params.floorId),
        label: label.trim(),
        meterId,
        status: 'active',
        // Conditionally spread, not `bhkType: trimmedBhk || undefined` —
        // the Firestore SDK rejects an explicit `undefined` field value,
        // so an unset optional field must be an absent key instead.
        ...(trimmedBhk ? { bhkType: trimmedBhk } : {}),
      });

      await batch.commit();
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the unit. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextField label="Unit label" value={label} onChangeText={setLabel} placeholder="101" />

        <TextField
          label="Type (optional)"
          value={bhkType}
          onChangeText={setBhkType}
          placeholder="2 BHK"
        />

        <TextField
          label="Meter number (optional)"
          value={meterNumber}
          onChangeText={setMeterNumber}
          placeholder="RR-12345"
        />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? 'Saving…' : 'Save unit'} onPress={handleSave} disabled={!canSubmit} />
      </ScrollView>
    </Screen>
  );
}

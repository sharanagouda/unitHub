import { useState } from 'react';

import { doc } from '@react-native-firebase/firestore';
import { asFloorId, asMeterId, asPropertyId, asUnitId, asUserId } from '@domain/ids';
import { metersCol, newBatch, unitsCol } from '@data/refs';
import { authInstance } from '@lib/auth';
import { useTheme } from '@ui/ThemeProvider';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';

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
  const t = useT();
  const [label, setLabel] = useState('');
  const [bhkType, setBhkType] = useState('');
  const [meterNumber, setMeterNumber] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = bhkType.trim().length > 0 && !saving;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const ownerUid = authInstance().currentUser?.uid;
      if (!ownerUid) throw new Error(t('common.notSignedIn'));

      const batch = newBatch();
      const unitRef = doc(unitsCol());
      const trimmedMeter = meterNumber.trim();
      const trimmedBhk = bhkType.trim();
      // The schema requires a non-empty label (every screen that lists
      // units displays it directly, with no null-check) — type is now the
      // mandatory field instead, so an owner who skips the label gets it
      // defaulted to the type rather than being blocked or stored blank.
      const effectiveLabel = label.trim() || trimmedBhk;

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
        label: effectiveLabel,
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
      setError(err instanceof Error ? err.message : t('form.unitError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextField label={t('form.unitLabel')} value={label} onChangeText={setLabel} placeholder="101" />

        <TextField label={t('form.type')} value={bhkType} onChangeText={setBhkType} placeholder="2 BHK" />

        <TextField
          label={t('form.meterNumber')}
          value={meterNumber}
          onChangeText={setMeterNumber}
          placeholder="RR-12345"
        />

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton title={saving ? t('common.saving') : t('form.saveUnit')} onPress={handleSave} disabled={!canSubmit} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

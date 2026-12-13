import { useMemo, useState } from 'react';

import { doc, serverTimestamp, setDoc, updateDoc } from '@react-native-firebase/firestore';
import { getDownloadURL, putFile } from '@react-native-firebase/storage';
import { asRepairId, asTenancyId, asUserId } from '@domain/ids';
import { repairDocRef, repairPhotoRef, repairsCol, tenancyDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { authInstance } from '@lib/auth';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { PhotoPicker, type PickedPhoto } from '@ui/components/PhotoPicker';
import { FREE_PLAN_MODE } from '@lib/plan';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';

interface Props {
  route: { params: { tenancyId: string } };
  navigation: { goBack: () => void };
}

/**
 * Fetches the tenancy itself rather than taking unitId/ownerId/
 * accessExpiresAt as route params — same minimal-params precedent as
 * LedgerScreen/RecordPaymentScreen.
 */
export function ReportIssueScreen({ route, navigation }: Props) {
  const theme = useTheme();
  const tenancyId = useMemo(() => asTenancyId(route.params.tenancyId), [route.params.tenancyId]);
  const { data: tenancy, loading: tenancyLoading, error: tenancyError } = useDoc(
    useMemo(() => tenancyDocRef(tenancyId), [tenancyId]),
  );

  const [title, setTitle] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // True once the issue itself is reported but photo upload failed — the
  // report must never be lost over a flaky upload, so this screen stays up
  // showing the error instead of auto-navigating back (which would hide it
  // before anyone could read it), and the primary action becomes a plain
  // dismiss rather than a re-submit.
  const [awaitingDismiss, setAwaitingDismiss] = useState(false);

  if (tenancyLoading && !tenancy) {
    return <CenteredMessage text="Loading your tenancy…" />;
  }
  if (tenancyError) {
    return <CenteredMessage text={`Couldn't load your tenancy: ${tenancyError.message}`} />;
  }
  if (!tenancy) {
    return <CenteredMessage text="This tenancy no longer exists." />;
  }

  const ownerId = tenancy.ownerId;
  const unitId = tenancy.unitId;
  const accessExpiresAt = tenancy.accessExpiresAt;
  const tenantUserId = tenancy.tenantUserId;

  const canSubmit = title.trim().length > 0 && !saving;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const tenantUid = authInstance().currentUser?.uid;
      if (!tenantUid) throw new Error('Not signed in.');

      const ref = doc(repairsCol());
      const repairId = asRepairId(ref.id);
      // The repair doc must exist before any photo upload — storage.rules'
      // ownership check reads it via firestore.get(), which fails for a
      // not-yet-created doc.
      await setDoc(ref, {
        id: repairId,
        ownerId,
        tenancyId,
        unitId,
        tenantUserId,
        accessExpiresAt,
        reportedByUid: asUserId(tenantUid),
        title: title.trim(),
        photoUrls: [],
        status: 'open',
        reportedAt: serverTimestamp(),
        completedAt: null,
        completedBy: null,
        expenseId: null,
      });

      if (photos.length > 0) {
        try {
          const urls = await Promise.all(
            photos.map(async (photo, i) => {
              const photoRef = repairPhotoRef(repairId, `${Date.now()}-${i}`);
              await putFile(photoRef, photo.uri, { contentType: photo.type ?? 'image/jpeg' });
              return getDownloadURL(photoRef);
            }),
          );
          await updateDoc(repairDocRef(repairId), { photoUrls: urls });
        } catch {
          setError('Issue reported, but photos failed to upload. You can report the issue again with photos later.');
          setAwaitingDismiss(true);
          setSaving(false);
          return;
        }
      }
      navigation.goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not report the issue. Try again.');
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextField
          label="What's wrong?"
          value={title}
          onChangeText={setTitle}
          placeholder="Leaking bathroom tap"
          editable={!awaitingDismiss}
        />

        <ThemedText variant="label" style={{ marginTop: theme.spacing.md, marginBottom: theme.spacing.xs }}>
          Photos (optional)
        </ThemedText>
        {/* Photos need Cloud Storage — not available in free-plan mode. */}
        {FREE_PLAN_MODE ? null : <PhotoPicker photos={photos} onChange={setPhotos} />}

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedButton
          title={awaitingDismiss ? 'Done' : saving ? 'Reporting…' : 'Report issue'}
          onPress={awaitingDismiss ? navigation.goBack : handleSave}
          disabled={!awaitingDismiss && !canSubmit}
        />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

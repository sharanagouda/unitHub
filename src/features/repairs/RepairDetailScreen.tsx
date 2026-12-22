import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { doc, serverTimestamp, updateDoc } from '@react-native-firebase/firestore';
import { asExpenseId, asRepairId } from '@domain/ids';
import { todayIST } from '@domain/dates';
import { rupees } from '@domain/money';
import { expensesCol, newBatch, repairDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDecimal } from '@ui/sanitizeInput';
import { Badge } from '@ui/components/Badge';
import { PhotoThumbnail } from '@ui/components/PhotoThumbnail';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { ZoomableImageViewer } from '@ui/components/ZoomableImageViewer';

// Loose on purpose, same precedent as LedgerScreen: registered on both the
// owner's Home stack and the tenant's Issues stack, each with a
// differently-named param list — only route.params.repairId is ever read.
interface Props {
  route: { params: { repairId: string } };
  navigation: { goBack: () => void };
  uid: string;
}

/**
 * Shared by both roles: the owner sees an optional cost field (entering one
 * auto-logs an Expense, category 'repairs' — see handleComplete), a tenant
 * just marks it done. A dedicated screen rather than a quick-action folded
 * into the owner's Home-tab row — same precedent as RecordPaymentScreen
 * never being folded into LedgerScreen's button, since this needs its own
 * input (the cost field).
 */
export function RepairDetailScreen({ route, navigation, uid }: Props) {
  const theme = useTheme();
  const repairId = useMemo(() => asRepairId(route.params.repairId), [route.params.repairId]);
  const { data: repair, loading, error } = useDoc(useMemo(() => repairDocRef(repairId), [repairId]));

  const [cost, setCost] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  if (loading && !repair) {
    return <CenteredMessage text="Loading issue…" />;
  }
  if (error) {
    return <CenteredMessage text={`Couldn't load this issue: ${error.message}`} />;
  }
  if (!repair) {
    return <CenteredMessage text="This issue no longer exists." />;
  }

  const isOwner = repair.ownerId === uid;
  const canComplete = repair.status === 'open';

  // Captured as plain locals rather than read from `repair` inside
  // handleComplete below: `repair` is narrowed to non-null here, but that
  // narrowing doesn't survive into a nested closure — same precedent as
  // RecordPaymentScreen's `tenantUserId`/`accessExpiresAt` locals.
  const repairOwnerId = repair.ownerId;
  const repairTitle = repair.title;

  async function handleComplete() {
    setSaving(true);
    setErr(null);
    try {
      if (isOwner) {
        const costNum = Number(cost);
        if (cost.trim() && costNum > 0) {
          const batch = newBatch();
          const expenseRef = doc(expensesCol());
          batch.set(expenseRef, {
            id: asExpenseId(expenseRef.id),
            ownerId: repairOwnerId,
            category: 'repairs',
            amountPaise: rupees(costNum),
            date: todayIST(),
            note: repairTitle,
            createdAt: serverTimestamp(),
          });
          batch.update(repairDocRef(repairId), {
            status: 'completed',
            completedAt: serverTimestamp(),
            completedBy: 'owner',
            expenseId: asExpenseId(expenseRef.id),
          });
          await batch.commit();
        } else {
          await updateDoc(repairDocRef(repairId), {
            status: 'completed',
            completedAt: serverTimestamp(),
            completedBy: 'owner',
          });
        }
      } else {
        await updateDoc(repairDocRef(repairId), {
          status: 'completed',
          completedAt: serverTimestamp(),
          completedBy: 'tenant',
        });
      }
      navigation.goBack();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update this issue. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <KeyboardAwareScrollView showsVerticalScrollIndicator={false}>
        {/* Title and status on one line; a long title wraps beside the badge. */}
        <View style={[styles.headerRow, { gap: theme.spacing.md }]}>
          <ThemedText variant="title" style={styles.title}>
            {repair.title}
          </ThemedText>
          <Badge
            label={repair.status === 'open' ? 'Open' : 'Completed'}
            tone={repair.status === 'open' ? 'warning' : 'success'}
          />
        </View>

        {repair.photoUrls.length > 0 ? (
          <View style={[styles.photoRow, { gap: theme.spacing.sm, marginTop: theme.spacing.md }]}>
            {repair.photoUrls.map((url, index) => (
              <PhotoThumbnail key={url} uri={url} onPress={() => setViewerIndex(index)} size={64} />
            ))}
          </View>
        ) : null}

        <ZoomableImageViewer
          uris={repair.photoUrls}
          initialIndex={viewerIndex ?? 0}
          visible={viewerIndex !== null}
          onClose={() => setViewerIndex(null)}
        />

        {canComplete ? (
          <>
            {isOwner ? (
              <TextField
                label="Cost (₹, optional)"
                value={cost}
                onChangeText={text => setCost(sanitizeDecimal(text))}
                keyboardType="decimal-pad"
                placeholder="500"
                style={{ marginTop: theme.spacing.md }}
              />
            ) : null}

            {err ? (
              <ThemedText variant="error" style={{ marginTop: theme.spacing.md }}>
                {err}
              </ThemedText>
            ) : null}

            <View style={{ marginTop: theme.spacing.lg }}>
              <ThemedButton title={saving ? 'Saving…' : 'Mark completed'} onPress={handleComplete} disabled={saving} />
            </View>
          </>
        ) : (
          <ThemedText variant="muted" style={{ marginTop: theme.spacing.md }}>
            {`Completed by ${repair.completedBy}`}
          </ThemedText>
        )}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: 'row', flexWrap: 'wrap' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flex: 1 },
});

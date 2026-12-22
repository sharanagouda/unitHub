import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { doc, serverTimestamp } from '@react-native-firebase/firestore';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
import { asExpenseId, asPersonalExpenseId, asRepairId, asUserId } from '@domain/ids';
import { calendarDate, formatCalendarDate, toCalendarDateIST, todayIST } from '@domain/dates';
import { formatINR, rupees } from '@domain/money';
import { expensesCol, newBatch, personalExpensesCol, repairDocRef } from '@data/refs';
import { useDoc } from '@data/hooks/useDoc';
import { CenteredMessage } from '@navigation/CenteredMessage';
import { useTheme } from '@ui/ThemeProvider';
import { sanitizeDecimal } from '@ui/sanitizeInput';
import { Badge } from '@ui/components/Badge';
import { DateField } from '@ui/components/DateField';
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
 * Shared by both roles. Either one may enter what they paid when marking it
 * done, with the date paid: the owner's cost is logged as an Expense, the
 * tenant's in their personal expenses (both category Repairs), and the
 * amount is kept on the repair for the Completed list's total. A dedicated screen rather than a quick-action folded
 * into the owner's Home-tab row — same precedent as RecordPaymentScreen
 * never being folded into LedgerScreen's button, since this needs its own
 * input (the cost field).
 */
export function RepairDetailScreen({ route, navigation, uid }: Props) {
  const theme = useTheme();
  const repairId = useMemo(() => asRepairId(route.params.repairId), [route.params.repairId]);
  const { data: repair, loading, error } = useDoc(useMemo(() => repairDocRef(repairId), [repairId]));

  const [cost, setCost] = useState('');
  const [paidDate, setPaidDate] = useState(todayIST() as string);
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
      const costNum = Number(cost);
      const costPaise = cost.trim() && costNum > 0 ? rupees(costNum) : null;
      const paidOn = calendarDate(DATE_RE.test(paidDate) ? paidDate : todayIST());
      const batch = newBatch();
      if (isOwner) {
        // A cost is also logged as an Expense (category Repairs) on the day paid.
        let expenseId = null;
        if (costPaise !== null) {
          const expenseRef = doc(expensesCol());
          expenseId = asExpenseId(expenseRef.id);
          batch.set(expenseRef, {
            id: expenseId,
            ownerId: repairOwnerId,
            category: 'repairs',
            amountPaise: costPaise,
            date: paidOn,
            note: repairTitle,
            createdAt: serverTimestamp(),
          });
        }
        batch.update(repairDocRef(repairId), {
          status: 'completed',
          completedAt: serverTimestamp(),
          completedBy: 'owner',
          ...(expenseId ? { expenseId, costPaise } : {}),
        });
      } else {
        // The tenant paid: it goes in their own expenses (category Repairs).
        if (costPaise !== null) {
          const ref = doc(personalExpensesCol());
          batch.set(ref, {
            id: asPersonalExpenseId(ref.id),
            tenantUserId: asUserId(uid),
            category: 'repairs',
            amountPaise: costPaise,
            date: paidOn,
            note: repairTitle,
            createdAt: serverTimestamp(),
          });
        }
        batch.update(repairDocRef(repairId), {
          status: 'completed',
          completedAt: serverTimestamp(),
          completedBy: 'tenant',
          ...(costPaise !== null ? { tenantCostPaise: costPaise } : {}),
        });
      }
      await batch.commit();
      navigation.goBack();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update this issue. Try again.');
    } finally {
      setSaving(false);
    }
  }

  /** Records a cost on an already-closed repair — same Expense /
   *  personal-expense logging as when closing it. */
  async function handleAddCost() {
    const costNum = Number(cost);
    if (!(costNum > 0)) return;
    setSaving(true);
    setErr(null);
    try {
      const costPaise = rupees(costNum);
      const paidOn = calendarDate(DATE_RE.test(paidDate) ? paidDate : todayIST());
      const batch = newBatch();
      if (isOwner) {
        const expenseRef = doc(expensesCol());
        const expenseId = asExpenseId(expenseRef.id);
        batch.set(expenseRef, {
          id: expenseId,
          ownerId: repairOwnerId,
          category: 'repairs',
          amountPaise: costPaise,
          date: paidOn,
          note: repairTitle,
          createdAt: serverTimestamp(),
        });
        batch.update(repairDocRef(repairId), { expenseId, costPaise });
      } else {
        const ref = doc(personalExpensesCol());
        batch.set(ref, {
          id: asPersonalExpenseId(ref.id),
          tenantUserId: asUserId(uid),
          category: 'repairs',
          amountPaise: costPaise,
          date: paidOn,
          note: repairTitle,
          createdAt: serverTimestamp(),
        });
        batch.update(repairDocRef(repairId), { tenantCostPaise: costPaise });
      }
      await batch.commit();
      setCost('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save the cost. Try again.');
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
            <TextField
              label={isOwner ? 'Cost you paid (₹, optional)' : 'Did you pay for it? Amount (₹, optional)'}
              value={cost}
              onChangeText={text => setCost(sanitizeDecimal(text))}
              keyboardType="decimal-pad"
              placeholder="500"
              style={{ marginTop: theme.spacing.md }}
            />
            {cost.trim() ? (
              <>
                <DateField label="Paid on" value={paidDate} onChangeText={setPaidDate} />
                <ThemedText variant="muted" style={{ marginBottom: theme.spacing.sm }}>
                  Also added to your Expenses as Repairs.
                </ThemedText>
              </>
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
          <View style={{ marginTop: theme.spacing.md, gap: theme.spacing.xs }}>
            <ThemedText variant="muted">
              {`Completed by ${repair.completedBy ?? '—'}${repair.completedAt ? ` on ${formatCalendarDate(toCalendarDateIST(repair.completedAt.toDate()))}` : ''}`}
            </ThemedText>
            {repair.costPaise ? <ThemedText variant="body">{`Owner paid ${formatINR(repair.costPaise)}`}</ThemedText> : null}
            {repair.tenantCostPaise ? (
              <ThemedText variant="body">{`Tenant paid ${formatINR(repair.tenantCostPaise)}`}</ThemedText>
            ) : null}

            {/* Forgot to enter it when closing (or closed before costs were
                recorded): add what you paid, once. */}
            {(isOwner ? !repair.costPaise : !repair.tenantCostPaise) ? (
              <View style={{ marginTop: theme.spacing.md }}>
                <TextField
                  label="Add what you paid (₹)"
                  value={cost}
                  onChangeText={text => setCost(sanitizeDecimal(text))}
                  keyboardType="decimal-pad"
                  placeholder="500"
                />
                {cost.trim() ? <DateField label="Paid on" value={paidDate} onChangeText={setPaidDate} /> : null}
                {err ? (
                  <ThemedText variant="error" style={{ marginBottom: theme.spacing.sm }}>
                    {err}
                  </ThemedText>
                ) : null}
                <ThemedButton
                  title={saving ? 'Saving…' : 'Save cost'}
                  onPress={handleAddCost}
                  disabled={saving || !(Number(cost) > 0)}
                  variant="secondary"
                />
              </View>
            ) : null}
          </View>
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

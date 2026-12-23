import { useMemo } from 'react';
import { View } from 'react-native';
import { formatCalendarDate, toCalendarDateIST } from '@domain/dates';
import { asUserId } from '@domain/ids';
import { noticesToShow } from '@domain/notices';
import { noticesForTenant } from '@data/refs';
import { useCollection } from '@data/hooks/useCollection';
import { useTheme } from '@ui/ThemeProvider';
import { Card } from '@ui/components/Card';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';

/** A Firestore Timestamp, or null for a moment after it was posted. */
function toDate(ts: unknown): Date | null {
  const t = ts as { toDate?: () => Date } | null;
  return t?.toDate ? t.toDate() : null;
}

/**
 * Notices from the owner on the tenant's Home (DECISIONS #28): the last 30
 * days, newest first. Nothing at all when there are none, so a quiet month
 * costs no space.
 */
export function NoticesCard({ uid }: { uid: string }) {
  const theme = useTheme();
  const t = useT();
  const { data } = useCollection(useMemo(() => noticesForTenant(asUserId(uid)), [uid]));
  const shown = useMemo(
    () => noticesToShow(data.map(n => ({ ...n, createdAt: toDate(n.createdAt) })), new Date()),
    [data],
  );
  if (shown.length === 0) return null;

  return (
    <Card style={{ marginBottom: theme.spacing.md }}>
      <ThemedText variant="subtitle">{`📢 ${t('notices.title')}`}</ThemedText>
      {shown.map(n => (
        <View key={n.id} style={{ marginTop: theme.spacing.sm }}>
          <ThemedText variant="body">{n.message}</ThemedText>
          <ThemedText variant="muted">
            {n.createdAt ? formatCalendarDate(toCalendarDateIST(n.createdAt)) : t('docs.justNow')}
          </ThemedText>
        </View>
      ))}
    </Card>
  );
}

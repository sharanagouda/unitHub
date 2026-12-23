import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { formatCalendarDate, toCalendarDateIST } from '@domain/dates';
import { asPropertyId, asUserId } from '@domain/ids';
import { NOTICE_MAX_LENGTH, noticeRecipients, sortNoticesNewestFirst } from '@domain/notices';
import { noticesByProperty, propertyDocRef, tenanciesByOwner, unitsByOwner } from '@data/refs';
import { deleteNotice, postNotice } from '@data/saveNotice';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { useTheme } from '@ui/ThemeProvider';
import { Card } from '@ui/components/Card';
import { Screen } from '@ui/components/Screen';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';

interface Props {
  route: { params: { propertyId: string } };
  uid: string;
}

function toDate(ts: unknown): Date | null {
  const t = ts as { toDate?: () => Date } | null;
  return t?.toDate ? t.toDate() : null;
}

/**
 * Post a short notice to every linked tenant of one property, and see or
 * delete the ones already posted (DECISIONS #28). Tenants see a notice on
 * their Home for 30 days.
 */
export function NoticesScreen({ route, uid }: Props) {
  const theme = useTheme();
  const t = useT();
  const ownerId = useMemo(() => asUserId(uid), [uid]);
  const propertyId = useMemo(() => asPropertyId(route.params.propertyId), [route.params.propertyId]);

  const { data: property } = useDoc(useMemo(() => propertyDocRef(propertyId), [propertyId]));
  const { data: tenancies } = useCollection(useMemo(() => tenanciesByOwner(ownerId), [ownerId]));
  const { data: units } = useCollection(useMemo(() => unitsByOwner(ownerId), [ownerId]));
  const { data: notices, loading } = useCollection(
    useMemo(() => noticesByProperty(propertyId, ownerId), [propertyId, ownerId]),
  );

  const recipients = useMemo(() => noticeRecipients(propertyId, tenancies, units), [propertyId, tenancies, units]);
  const sorted = useMemo(
    () => sortNoticesNewestFirst(notices.map(n => ({ ...n, createdAt: toDate(n.createdAt) }))),
    [notices],
  );

  const [message, setMessage] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePost() {
    if (!message.trim()) {
      setError(t('notices.needText'));
      return;
    }
    setPosting(true);
    setError(null);
    try {
      await postNotice({ ownerId, propertyId, message, tenantUserIds: recipients });
      setMessage('');
    } catch {
      setError(t('notices.postError'));
    } finally {
      setPosting(false);
    }
  }

  function handleDelete(id: string, text: string) {
    Alert.alert(t('notices.deleteTitle'), text, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          deleteNotice(id).catch(() => setError(t('notices.deleteError')));
        },
      },
    ]);
  }

  return (
    <Screen>
      <ScreenScrollView showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {t('notices.hint', { property: property?.name ?? '' })}
        </ThemedText>

        {recipients.length === 0 ? (
          <ThemedText variant="body" style={{ marginBottom: theme.spacing.md }}>
            {t('notices.noLinked')}
          </ThemedText>
        ) : (
          <>
            <TextField
              label={t('notices.message')}
              value={message}
              onChangeText={setMessage}
              placeholder={t('notices.placeholder')}
              maxLength={NOTICE_MAX_LENGTH}
            />
            <ThemedButton
              title={
                posting
                  ? t('notices.posting')
                  : recipients.length === 1
                    ? t('notices.postToOne')
                    : t('notices.postToMany', { n: recipients.length })
              }
              onPress={handlePost}
              disabled={posting}
            />
          </>
        )}

        {error ? (
          <ThemedText variant="error" style={{ marginTop: theme.spacing.sm }}>
            {error}
          </ThemedText>
        ) : null}

        <ThemedText variant="subtitle" style={{ marginTop: theme.spacing.lg, marginBottom: theme.spacing.sm }}>
          {t('notices.posted')}
        </ThemedText>
        {loading ? null : sorted.length === 0 ? (
          <ThemedText variant="muted">{t('notices.empty')}</ThemedText>
        ) : (
          sorted.map(n => (
            <Card key={n.id} style={{ marginBottom: theme.spacing.sm }}>
              <ThemedText variant="body">{n.message}</ThemedText>
              <View style={[styles.metaRow, { marginTop: theme.spacing.xs }]}>
                <ThemedText variant="muted">
                  {`${n.createdAt ? formatCalendarDate(toCalendarDateIST(n.createdAt)) : t('docs.justNow')} · ${
                    n.tenantUserIds.length === 1
                      ? t('notices.sentToOne')
                      : t('notices.sentToMany', { n: n.tenantUserIds.length })
                  }`}
                </ThemedText>
                <Pressable onPress={() => handleDelete(n.id, n.message)} hitSlop={8} accessibilityRole="button">
                  <ThemedText variant="label" style={{ color: theme.colors.danger }}>
                    {t('common.delete')}
                  </ThemedText>
                </Pressable>
              </View>
            </Card>
          ))
        )}
      </ScreenScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});

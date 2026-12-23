import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { formatCalendarDate, toCalendarDateIST } from '@domain/dates';
import { asPropertyId, asUserId } from '@domain/ids';
import { NOTICE_MAX_LENGTH, noticeRecipientOptions, noticeUnlinkedTenants, sortNoticesNewestFirst } from '@domain/notices';
import { noticesByProperty, propertyDocRef, tenanciesByOwner, unitsByOwner } from '@data/refs';
import { deleteNotice, postNotice } from '@data/saveNotice';
import { useCollection } from '@data/hooks/useCollection';
import { useDoc } from '@data/hooks/useDoc';
import { useTheme } from '@ui/ThemeProvider';
import { Card } from '@ui/components/Card';
import { Icon } from '@ui/components/Icon';
import { Screen } from '@ui/components/Screen';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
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

function CheckRow({
  label,
  checked,
  onPress,
  bold = false,
}: {
  label: string;
  checked: boolean;
  onPress: () => void;
  bold?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.checkRow, { paddingVertical: theme.spacing.xs, opacity: pressed ? 0.7 : 1 }]}
    >
      <Icon
        name={checked ? 'checkBox' : 'checkBoxBlank'}
        size={22}
        color={checked ? theme.colors.primary : theme.colors.textMuted}
      />
      <ThemedText variant={bold ? 'label' : 'body'} style={styles.flex}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/**
 * Post a short notice to all or some linked tenants of one property, and see or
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

  const options = useMemo(() => noticeRecipientOptions(propertyId, tenancies, units), [propertyId, tenancies, units]);
  const unlinked = useMemo(() => noticeUnlinkedTenants(propertyId, tenancies, units), [propertyId, tenancies, units]);
  // Who is left out, not who is in: everyone starts selected, and a tenant
  // who links while the screen is open is included too.
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const recipients = useMemo(
    () => options.filter(o => !excluded.has(o.tenantUserId)).map(o => o.tenantUserId),
    [options, excluded],
  );
  const allSelected = recipients.length === options.length;

  function toggle(tenantUserId: string) {
    setExcluded(prev => {
      const next = new Set(prev);
      if (next.has(tenantUserId)) next.delete(tenantUserId);
      else next.add(tenantUserId);
      return next;
    });
  }
  function toggleAll() {
    setExcluded(allSelected ? new Set(options.map(o => o.tenantUserId)) : new Set());
  }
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
    if (recipients.length === 0) {
      setError(t('notices.chooseOne'));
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
      {/* "handled": tapping Send with the keyboard open sends, instead of
          only closing the keyboard. */}
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {t('notices.hint', { property: property?.name ?? '' })}
        </ThemedText>

        {options.length === 0 ? (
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
            {options.length > 1 ? (
              <View style={{ marginBottom: theme.spacing.md }}>
                <ThemedText variant="label" style={{ marginBottom: theme.spacing.xs }}>
                  {t('notices.sendTo')}
                </ThemedText>
                <CheckRow label={t('notices.allTenants')} checked={allSelected} onPress={toggleAll} bold />
                {options.map(o => (
                  <CheckRow
                    key={o.tenantUserId}
                    label={o.title}
                    checked={!excluded.has(o.tenantUserId)}
                    onPress={() => toggle(o.tenantUserId)}
                  />
                ))}
              </View>
            ) : null}
            <ThemedButton
              title={
                posting
                  ? t('notices.posting')
                  : recipients.length === 0
                    ? t('notices.chooseOne')
                    : recipients.length === 1
                    ? t('notices.postToOne')
                    : t('notices.postToMany', { n: recipients.length })
              }
              onPress={handlePost}
              disabled={posting || recipients.length === 0}
            />
          </>
        )}

        {options.length > 0 && unlinked.length > 0 ? (
          <ThemedText variant="muted" style={{ marginTop: theme.spacing.sm }}>
            {t('notices.notLinked', { names: unlinked.join(', ') })}
          </ThemedText>
        ) : null}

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
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
});

import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { asTenancyId, asUserId } from '@domain/ids';
import { formatCalendarDate, toCalendarDateIST } from '@domain/dates';
import { tenancyDocumentsByTenancy } from '@data/refs';
import type { TenancyDocumentDoc } from '@data/schemas/tenancyDocument';
import { useCollection } from '@data/hooks/useCollection';
import {
  MAX_DOCUMENTS_PER_TENANCY,
  addTenancyDocument,
  deleteTenancyDocument,
  loadTenancyDocumentData,
  pickDocumentPhoto,
  shareTenancyDocument,
  type PickedDocumentPhoto,
} from '@lib/tenancyDocuments';
import { useTheme } from '@ui/ThemeProvider';
import { Card } from '@ui/components/Card';
import { Icon } from '@ui/components/Icon';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { ZoomableImageViewer } from '@ui/components/ZoomableImageViewer';
import { useT, englishT, type StringKey } from '@i18n';

const LABEL_SUGGESTIONS = ['docs.aadhaar', 'docs.pan', 'docs.agreement', 'docs.photo', 'docs.police'] as const satisfies readonly StringKey[];

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function addedOn(d: TenancyDocumentDoc): string {
  // createdAt is a pending serverTimestamp (null-ish) for a moment after upload.
  const ts = d.createdAt as unknown as { toDate?: () => Date } | null;
  return ts?.toDate ? formatCalendarDate(toCalendarDateIST(ts.toDate())) : englishT('docs.justNow');
}

interface Opened {
  doc: TenancyDocumentDoc;
  base64: string;
}

/**
 * "Documents" section of a tenancy (DECISIONS #22): photos of the tenant's
 * ID, agreement etc., compressed and kept in Firestore. Tap to preview
 * (pinch-zoom), share or save via the share sheet. The owner adds and
 * deletes them on the ledger; the linked tenant sees the same list
 * `readOnly` (DECISIONS #28). They're all deleted when the tenant moves
 * out, so the card is only shown for an active tenancy.
 */
export function TenancyDocumentsCard({
  tenancyId,
  ownerId,
  readOnly = false,
}: {
  tenancyId: string;
  ownerId: string;
  readOnly?: boolean;
}) {
  const theme = useTheme();
  const t = useT();
  const { data: docs, loading } = useCollection(
    useMemo(() => tenancyDocumentsByTenancy(asTenancyId(tenancyId), asUserId(ownerId)), [tenancyId, ownerId]),
  );
  const sorted = useMemo(() => [...docs].sort((a, b) => a.label.localeCompare(b.label)), [docs]);

  const [picked, setPicked] = useState<PickedDocumentPhoto | null>(null);
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);

  const full = docs.length >= MAX_DOCUMENTS_PER_TENANCY;
  const canEdit = !readOnly;

  async function pick(source: 'camera' | 'gallery') {
    setError(null);
    try {
      const photo = await pickDocumentPhoto(source);
      if (photo) {
        setPicked(photo);
        setLabel('');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('docs.photoError'));
    }
  }

  function handleAdd() {
    if (full) return;
    Alert.alert(t('docs.addTitle'), t('docs.addBody'), [
      { text: t('docs.camera'), onPress: () => pick('camera') },
      { text: t('docs.gallery'), onPress: () => pick('gallery') },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  }

  async function handleSave() {
    if (!picked) return;
    if (!label.trim()) {
      setError(t('docs.needName'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await addTenancyDocument({ ownerId, tenancyId, label, photo: picked });
      setPicked(null);
      setLabel('');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('docs.saveError'));
    } finally {
      setSaving(false);
    }
  }

  async function handleOpen(d: TenancyDocumentDoc) {
    setOpeningId(d.id);
    setError(null);
    try {
      const base64 = await loadTenancyDocumentData(d.id);
      if (!base64) setError(t('docs.loadError'));
      else setOpened({ doc: d, base64 });
    } catch {
      setError(t('docs.loadErrorNet'));
    } finally {
      setOpeningId(null);
    }
  }

  function handleDelete(d: TenancyDocumentDoc) {
    Alert.alert(t('docs.deleteTitle'), d.label, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          setOpened(null);
          deleteTenancyDocument(d.id).catch(() => setError(t('docs.deleteError')));
        },
      },
    ]);
  }

  return (
    <Card style={{ marginTop: theme.spacing.md }}>
      <View style={styles.header}>
        <ThemedText variant="subtitle">{t('docs.title')}</ThemedText>
        {canEdit && !picked && !full ? (
          <Pressable onPress={handleAdd} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('docs.addA11y')}>
            <View style={styles.headerAction}>
              <Icon name="add" size={20} color={theme.colors.primary} />
              <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                {t('common.add')}
              </ThemedText>
            </View>
          </Pressable>
        ) : null}
      </View>
      <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
        {t(readOnly ? 'docs.tenantHint' : 'docs.hint')}
      </ThemedText>

      {picked ? (
        <View style={{ marginTop: theme.spacing.md, gap: theme.spacing.sm }}>
          <ThemedText variant="body">{t('docs.photoReady', { size: formatSize(picked.sizeBytes) })}</ThemedText>
          <View style={[styles.chips, { gap: theme.spacing.xs }]}>
            {LABEL_SUGGESTIONS.map(s => (
              <Pressable
                key={s}
                onPress={() => setLabel(t(s))}
                style={[
                  styles.chip,
                  {
                    borderColor: label === t(s) ? theme.colors.primary : theme.colors.border,
                    paddingHorizontal: theme.spacing.sm,
                  },
                ]}
              >
                <ThemedText variant="label" style={{ color: label === t(s) ? theme.colors.primary : theme.colors.text }}>
                  {t(s)}
                </ThemedText>
              </Pressable>
            ))}
          </View>
          <TextField
            label={t('docs.name')}
            value={label}
            onChangeText={setLabel}
            placeholder={t('docs.namePlaceholder')}
            maxLength={60}
          />
          <View style={[styles.row, { gap: theme.spacing.sm }]}>
            <View style={styles.col}>
              <ThemedButton title={t('common.cancel')} variant="secondary" onPress={() => setPicked(null)} disabled={saving} />
            </View>
            <View style={styles.col}>
              <ThemedButton title={saving ? t('common.saving') : t('common.save')} onPress={handleSave} disabled={saving} />
            </View>
          </View>
        </View>
      ) : null}

      {error ? (
        <ThemedText variant="error" style={{ marginTop: theme.spacing.sm }}>
          {error}
        </ThemedText>
      ) : null}

      {loading ? null : sorted.length === 0 && !picked ? (
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.md }}>
          {t(readOnly ? 'docs.noneShared' : 'docs.none')}
        </ThemedText>
      ) : (
        <View style={{ marginTop: theme.spacing.sm }}>
          {sorted.map(d => (
            <Pressable
              key={d.id}
              onPress={() => handleOpen(d)}
              {...(canEdit ? { onLongPress: () => handleDelete(d) } : {})}
              accessibilityRole="button"
              accessibilityLabel={t('docs.open', { label: d.label })}
              style={[styles.docRow, { borderColor: theme.colors.border, paddingVertical: theme.spacing.sm }]}
            >
              <View style={styles.col}>
                <ThemedText variant="body">{d.label}</ThemedText>
                <ThemedText variant="muted">{`${addedOn(d)} · ${formatSize(d.sizeBytes)}`}</ThemedText>
              </View>
              {openingId === d.id ? <ActivityIndicator color={theme.colors.primary} /> : null}
            </Pressable>
          ))}
          {canEdit && full ? (
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.sm }}>
              {t('docs.limit', { n: MAX_DOCUMENTS_PER_TENANCY })}
            </ThemedText>
          ) : null}
        </View>
      )}

      <ZoomableImageViewer
        uris={opened ? [`data:image/jpeg;base64,${opened.base64}`] : []}
        initialIndex={0}
        visible={opened !== null}
        onClose={() => setOpened(null)}
        {...(opened ? { title: opened.doc.label } : {})}
        actions={
          opened ? (
            <View style={[styles.row, { gap: theme.spacing.sm }]}>
              <View style={styles.col}>
                <ThemedButton
                  title={t('docs.downloadShare')}
                  onPress={() => shareTenancyDocument(opened.doc.label, opened.base64).catch(() => {})}
                />
              </View>
              {canEdit ? (
                <View style={styles.col}>
                  <ThemedButton title={t('common.delete')} variant="danger" onPress={() => handleDelete(opened.doc)} />
                </View>
              ) : null}
            </View>
          ) : null
        }
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { borderWidth: 1, borderRadius: 16, paddingVertical: 4 },
  row: { flexDirection: 'row' },
  col: { flex: 1 },
  docRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth },
});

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

const LABEL_SUGGESTIONS = ['Aadhaar', 'PAN card', 'Rental agreement', 'Photo', 'Police verification'];

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function addedOn(d: TenancyDocumentDoc): string {
  // createdAt is a pending serverTimestamp (null-ish) for a moment after upload.
  const ts = d.createdAt as unknown as { toDate?: () => Date } | null;
  return ts?.toDate ? formatCalendarDate(toCalendarDateIST(ts.toDate())) : 'Just now';
}

interface Opened {
  doc: TenancyDocumentDoc;
  base64: string;
}

/**
 * Owner-only "Documents" section of a tenancy's ledger (DECISIONS #22):
 * photos of the tenant's ID, agreement etc., compressed and kept in
 * Firestore. Tap to preview (pinch-zoom), share or save via the share
 * sheet, or delete. They're all deleted when the tenant moves out, so the
 * card is only shown for an active tenancy.
 */
export function TenancyDocumentsCard({ tenancyId, ownerId }: { tenancyId: string; ownerId: string }) {
  const theme = useTheme();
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

  async function pick(source: 'camera' | 'gallery') {
    setError(null);
    try {
      const photo = await pickDocumentPhoto(source);
      if (photo) {
        setPicked(photo);
        setLabel('');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not get the photo.');
    }
  }

  function handleAdd() {
    if (full) return;
    Alert.alert('Add a document', 'For a PDF or a multi-page document, add a photo of each page.', [
      { text: 'Camera', onPress: () => void pick('camera') },
      { text: 'Choose from gallery', onPress: () => void pick('gallery') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  async function handleSave() {
    if (!picked) return;
    if (!label.trim()) {
      setError('Give the document a name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await addTenancyDocument({ ownerId, tenancyId, label, photo: picked });
      setPicked(null);
      setLabel('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the document.');
    } finally {
      setSaving(false);
    }
  }

  async function handleOpen(d: TenancyDocumentDoc) {
    setOpeningId(d.id);
    setError(null);
    try {
      const base64 = await loadTenancyDocumentData(d.id);
      if (!base64) setError('This document could not be loaded.');
      else setOpened({ doc: d, base64 });
    } catch {
      setError('This document could not be loaded. Check your connection.');
    } finally {
      setOpeningId(null);
    }
  }

  function handleDelete(d: TenancyDocumentDoc) {
    Alert.alert('Delete this document?', d.label, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setOpened(null);
          deleteTenancyDocument(d.id).catch(() => setError('Could not delete the document.'));
        },
      },
    ]);
  }

  return (
    <Card style={{ marginTop: theme.spacing.md }}>
      <View style={styles.header}>
        <ThemedText variant="subtitle">Documents</ThemedText>
        {!picked && !full ? (
          <Pressable onPress={handleAdd} hitSlop={12} accessibilityRole="button" accessibilityLabel="Add document">
            <View style={styles.headerAction}>
              <Icon name="add" size={20} color={theme.colors.primary} />
              <ThemedText variant="label" style={{ color: theme.colors.primary }}>
                Add
              </ThemedText>
            </View>
          </Pressable>
        ) : null}
      </View>
      <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
        ID proof, agreement and other papers. Deleted automatically when the tenant moves out.
      </ThemedText>

      {picked ? (
        <View style={{ marginTop: theme.spacing.md, gap: theme.spacing.sm }}>
          <ThemedText variant="body">{`Photo ready (${formatSize(picked.sizeBytes)}). What is it?`}</ThemedText>
          <View style={[styles.chips, { gap: theme.spacing.xs }]}>
            {LABEL_SUGGESTIONS.map(s => (
              <Pressable
                key={s}
                onPress={() => setLabel(s)}
                style={[
                  styles.chip,
                  {
                    borderColor: label === s ? theme.colors.primary : theme.colors.border,
                    paddingHorizontal: theme.spacing.sm,
                  },
                ]}
              >
                <ThemedText variant="label" style={{ color: label === s ? theme.colors.primary : theme.colors.text }}>
                  {s}
                </ThemedText>
              </Pressable>
            ))}
          </View>
          <TextField label="Document name" value={label} onChangeText={setLabel} placeholder="e.g. Aadhaar (front)" maxLength={60} />
          <View style={[styles.row, { gap: theme.spacing.sm }]}>
            <View style={styles.col}>
              <ThemedButton title="Cancel" variant="secondary" onPress={() => setPicked(null)} disabled={saving} />
            </View>
            <View style={styles.col}>
              <ThemedButton title={saving ? 'Saving…' : 'Save'} onPress={handleSave} disabled={saving} />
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
          No documents yet.
        </ThemedText>
      ) : (
        <View style={{ marginTop: theme.spacing.sm }}>
          {sorted.map(d => (
            <Pressable
              key={d.id}
              onPress={() => void handleOpen(d)}
              onLongPress={() => handleDelete(d)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${d.label}`}
              style={[styles.docRow, { borderColor: theme.colors.border, paddingVertical: theme.spacing.sm }]}
            >
              <View style={styles.col}>
                <ThemedText variant="body">{d.label}</ThemedText>
                <ThemedText variant="muted">{`${addedOn(d)} · ${formatSize(d.sizeBytes)}`}</ThemedText>
              </View>
              {openingId === d.id ? <ActivityIndicator color={theme.colors.primary} /> : null}
            </Pressable>
          ))}
          {full ? (
            <ThemedText variant="muted" style={{ marginTop: theme.spacing.sm }}>
              {`Limit of ${MAX_DOCUMENTS_PER_TENANCY} documents reached — delete one to add another.`}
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
                  title="Download / Share"
                  onPress={() => void shareTenancyDocument(opened.doc.label, opened.base64).catch(() => {})}
                />
              </View>
              <View style={styles.col}>
                <ThemedButton title="Delete" variant="danger" onPress={() => handleDelete(opened.doc)} />
              </View>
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

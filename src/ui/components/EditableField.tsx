import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type KeyboardTypeOptions } from 'react-native';
import { useTheme } from '../ThemeProvider';
import { Icon } from './Icon';
import { TextField } from './TextField';
import { ThemedText } from './ThemedText';
import { useT } from '@i18n';

interface Props {
  label: string;
  /** The saved value, as edited (e.g. phone digits without the country code). */
  value: string;
  /** How the saved value reads when not editing; defaults to `value`. */
  displayValue?: string;
  /** Shown instead of the value when nothing is saved yet. */
  emptyText?: string;
  /** Open straight into the field — e.g. a required value with nothing saved. */
  startEditing?: boolean;
  onSave: (draft: string) => Promise<void>;
  /** Applied to every keystroke, e.g. digits-only. */
  sanitize?: (text: string) => string;
  isValid?: (draft: string) => boolean;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  maxLength?: number;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  prefix?: ReactNode;
}

/**
 * A labeled value with a pencil icon that turns into a text field and a
 * round check button — the More screen's display-name pattern, made
 * reusable so the phone number can work the same way.
 */
export function EditableField({
  label,
  value,
  displayValue,
  emptyText,
  startEditing = false,
  onSave,
  sanitize = t => t,
  isValid = t => t.trim().length > 0,
  placeholder,
  keyboardType,
  maxLength,
  autoCapitalize,
  prefix,
}: Props) {
  const theme = useTheme();
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = draft ?? value;
  const isEditing = editing || startEditing;
  const canSave = isValid(current) && !saving;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(current);
      setEditing(false);
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('editable.saveError', { label: label.toLowerCase() }));
    } finally {
      setSaving(false);
    }
  }

  const labelStyle = { marginTop: theme.spacing.md, marginBottom: theme.spacing.xs };
  const shown = displayValue ?? value;

  return (
    <View>
      {isEditing ? (
        <View style={[styles.editRow, { gap: theme.spacing.sm }]}>
          <TextField
            label={label}
            value={current}
            onChangeText={text => setDraft(sanitize(text))}
            {...(placeholder ? { placeholder } : {})}
            {...(keyboardType ? { keyboardType } : {})}
            {...(maxLength ? { maxLength } : {})}
            {...(autoCapitalize ? { autoCapitalize } : {})}
            {...(prefix ? { prefix } : {})}
            // Focus when opened by its pencil, so typing lands here — not in
            // another field already open on the screen (e.g. an empty
            // display name, which starts open). Not for `startEditing`, which
            // would pop the keyboard just by opening the screen.
            autoFocus={editing}
            style={{ ...styles.field, marginTop: theme.spacing.md }}
          />
          <Pressable
            onPress={handleSave}
            disabled={!canSave}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('editable.save', { label: label.toLowerCase() })}
            style={({ pressed }) => [
              styles.saveButton,
              // Same trailing margin as TextField's own, so flex-end lines
              // the circle up with the input box rather than its label.
              { marginBottom: theme.spacing.md, backgroundColor: theme.colors.primary, opacity: !canSave ? 0.4 : pressed ? 0.8 : 1 },
            ]}
          >
            <Icon name="check" size={20} color={theme.colors.onPrimary} />
          </Pressable>
        </View>
      ) : (
        <>
          <ThemedText variant="label" style={labelStyle}>
            {label}
          </ThemedText>
          <View style={[styles.row, { marginTop: theme.spacing.xs }]}>
            <ThemedText variant={shown ? 'body' : 'muted'} style={styles.text} numberOfLines={1}>
              {shown || emptyText || ''}
            </ThemedText>
            <Pressable
              onPress={() => setEditing(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('editable.edit', { label: label.toLowerCase() })}
            >
              <Icon name="edit" size={18} color={theme.colors.textMuted} />
            </Pressable>
          </View>
        </>
      )}
      {error ? (
        <ThemedText variant="error" style={{ marginTop: theme.spacing.sm }}>
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  text: { flex: 1 },
  editRow: { flexDirection: 'row', alignItems: 'flex-end' },
  saveButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});

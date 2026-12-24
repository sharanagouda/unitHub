import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { asUserId } from '@domain/ids';
import { isEmptyNote, NOTE_ITEM_MAX, NOTE_MAX_ITEMS, NOTE_MAX_TEXT, type NoteItem } from '@domain/notes';
import { noteDocRef } from '@data/refs';
import { deleteNote, saveNote } from '@data/saveNote';
import { useDoc } from '@data/hooks/useDoc';
import { useTheme } from '@ui/ThemeProvider';
import { Icon } from '@ui/components/Icon';
import { KeyboardAwareScrollView } from '@ui/components/KeyboardAwareScrollView';
import { Screen } from '@ui/components/Screen';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';

interface Props {
  route: { params?: { noteId?: string } };
  navigation: { goBack: () => void };
  uid: string;
}

/**
 * Write or change a private note: free text, checklist rows, or both, and
 * whether it's pinned to Home (DECISIONS #29). Saving doesn't wait for the
 * server, so it works offline; Firestore syncs it when back online.
 */
export function EditNoteScreen({ route, navigation, uid }: Props) {
  const theme = useTheme();
  const t = useT();
  const noteId = route.params?.noteId;
  const { data: existing } = useDoc(useMemo(() => (noteId ? noteDocRef(noteId) : null), [noteId]));

  const [text, setText] = useState('');
  const [items, setItems] = useState<NoteItem[]>([]);
  const [pinned, setPinned] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fill the form once, when an existing note first loads — later snapshots
  // (e.g. our own save echoing back) must not overwrite what's being typed.
  const filled = useRef(false);
  useEffect(() => {
    if (filled.current || !existing) return;
    filled.current = true;
    setText(existing.text);
    setItems(existing.items.map(i => ({ ...i })));
    setPinned(existing.pinned);
  }, [existing]);

  const inputStyle = {
    color: theme.colors.text,
    fontSize: theme.fontSize.md,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  };

  function setItem(index: number, change: Partial<NoteItem>) {
    setItems(prev => prev.map((item, i) => (i === index ? { ...item, ...change } : item)));
  }

  function handleSave() {
    if (isEmptyNote(text, items)) {
      setError(t('notes.needText'));
      return;
    }
    saveNote({ id: noteId, userId: asUserId(uid), text, items, pinned }).catch(() =>
      Alert.alert(t('notes.saveError')),
    );
    navigation.goBack();
  }

  function handleDelete() {
    if (!noteId) return;
    Alert.alert(t('notes.deleteTitle'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          deleteNote(noteId).catch(() => Alert.alert(t('notes.deleteError')));
          navigation.goBack();
        },
      },
    ]);
  }

  return (
    <Screen>
      <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <TextInput
          value={text}
          onChangeText={v => {
            setText(v);
            setError(null);
          }}
          placeholder={t('notes.placeholder')}
          placeholderTextColor={theme.colors.textMuted}
          multiline
          maxLength={NOTE_MAX_TEXT}
          autoFocus={!noteId}
          accessibilityLabel={t('notes.placeholder')}
          style={[styles.text, inputStyle, { padding: theme.spacing.md, marginBottom: theme.spacing.md }]}
        />

        {items.map((item, i) => (
          <View key={i} style={[styles.itemRow, { marginBottom: theme.spacing.xs }]}>
            <Pressable
              onPress={() => setItem(i, { done: !item.done })}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.done }}
              accessibilityLabel={item.text || t('notes.itemPlaceholder')}
              hitSlop={6}
            >
              <Icon
                name={item.done ? 'checkBox' : 'checkBoxBlank'}
                size={22}
                color={item.done ? theme.colors.primary : theme.colors.textMuted}
              />
            </Pressable>
            <TextInput
              value={item.text}
              onChangeText={v => setItem(i, { text: v })}
              placeholder={t('notes.itemPlaceholder')}
              placeholderTextColor={theme.colors.textMuted}
              maxLength={NOTE_ITEM_MAX}
              autoFocus={item.text === '' && i === items.length - 1}
              accessibilityLabel={t('notes.itemPlaceholder')}
              style={[styles.item, inputStyle, { paddingHorizontal: theme.spacing.sm }]}
            />
            <Pressable
              onPress={() => setItems(prev => prev.filter((_, j) => j !== i))}
              accessibilityRole="button"
              accessibilityLabel={t('notes.removeItem')}
              hitSlop={8}
            >
              <ThemedText variant="body" style={{ color: theme.colors.textMuted }}>
                ✕
              </ThemedText>
            </Pressable>
          </View>
        ))}
        {items.length < NOTE_MAX_ITEMS ? (
          <Pressable
            onPress={() => setItems(prev => [...prev, { text: '', done: false }])}
            accessibilityRole="button"
            hitSlop={6}
            style={{ marginBottom: theme.spacing.lg, marginTop: theme.spacing.xs }}
          >
            <ThemedText variant="label" style={{ color: theme.colors.primary }}>
              {t('notes.addItem')}
            </ThemedText>
          </Pressable>
        ) : null}

        <View style={[styles.pinRow, { marginBottom: theme.spacing.lg }]}>
          <ThemedText variant="body">{`📌 ${t('notes.pin')}`}</ThemedText>
          <Switch value={pinned} onValueChange={setPinned} accessibilityLabel={t('notes.pin')} />
        </View>

        {error ? (
          <ThemedText variant="error" style={{ marginBottom: theme.spacing.sm }}>
            {error}
          </ThemedText>
        ) : null}
        <ThemedButton title={t('notes.save')} onPress={handleSave} />
        {noteId ? (
          <View style={{ marginTop: theme.spacing.md }}>
            <ThemedButton title={t('common.delete')} onPress={handleDelete} variant="secondary" />
          </View>
        ) : null}
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.md }}>
          {t('notes.private')}
        </ThemedText>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  text: { minHeight: 140, borderWidth: 1, borderRadius: 12, textAlignVertical: 'top' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  item: { flex: 1, height: 40, borderWidth: 1, borderRadius: 8 },
  pinRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});

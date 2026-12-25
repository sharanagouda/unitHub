import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { deleteNote } from '@data/saveNote';
import { useTheme } from '@ui/ThemeProvider';
import { Card } from '@ui/components/Card';
import { Icon } from '@ui/components/Icon';
import { Screen } from '@ui/components/Screen';
import { ScreenScrollView } from '@ui/components/ScreenScrollView';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { useT } from '@i18n';
import { formatCalendarDate } from '@domain/dates';
import { NotePreview } from './NotePreview';
import { localDay } from './EditNoteScreen';
import { useNoteReminders } from './noteReminders';
import { useNotes } from './useNotes';

interface Props {
  navigation: { navigate: (screen: 'EditNote', params: { noteId?: string }) => void };
  uid: string;
}

/** All of the tenant's notes, pinned first (DECISIONS #29). */
export function NotesScreen({ navigation, uid }: Props) {
  const theme = useTheme();
  const t = useT();
  const { notes, loading, toggleItem } = useNotes(uid);
  const reminders = useNoteReminders();

  function confirmDelete(id: string) {
    Alert.alert(t('notes.deleteTitle'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          deleteNote(id).catch(() => Alert.alert(t('notes.deleteError')));
          reminders.clear(id);
        },
      },
    ]);
  }

  return (
    <Screen>
      <ScreenScrollView showsVerticalScrollIndicator={false}>
        <ThemedText variant="muted" style={{ marginBottom: theme.spacing.md }}>
          {t('notes.private')}
        </ThemedText>
        <View style={{ marginBottom: theme.spacing.md }}>
          <ThemedButton title={t('notes.new')} onPress={() => navigation.navigate('EditNote', {})} />
        </View>
        {loading ? null : notes.length === 0 ? (
          <ThemedText variant="muted">{t('notes.empty')}</ThemedText>
        ) : (
          notes.map(n => (
            <Pressable
              key={n.id}
              onPress={() => navigation.navigate('EditNote', { noteId: n.id })}
              accessibilityRole="button"
              style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
            >
              <Card style={{ marginBottom: theme.spacing.sm }}>
                <View style={styles.topRow}>
                  <View style={styles.flex}>
                    {n.pinned ? (
                      <ThemedText variant="label" style={{ ...styles.pinned, color: theme.colors.primary }}>
                        {`📌 ${t('notes.pinned')}`}
                      </ThemedText>
                    ) : null}
                    {reminders.get(n.id) ? (
                      <ThemedText variant="label" style={{ ...styles.pinned, color: theme.colors.textMuted }}>
                        {`⏰ ${formatCalendarDate(localDay(reminders.get(n.id) as Date))}`}
                      </ThemedText>
                    ) : null}
                    <NotePreview text={n.text} items={n.items} textLines={6} maxItems={8} onToggleItem={i => toggleItem(n, i)} />
                  </View>
                  <View style={[styles.actions, { gap: theme.spacing.md }]}>
                    <Pressable
                      onPress={() => navigation.navigate('EditNote', { noteId: n.id })}
                      accessibilityRole="button"
                      accessibilityLabel={t('common.edit')}
                      hitSlop={8}
                    >
                      <Icon name="edit" size={20} color={theme.colors.textMuted} />
                    </Pressable>
                    <Pressable
                      onPress={() => confirmDelete(n.id)}
                      accessibilityRole="button"
                      accessibilityLabel={t('common.delete')}
                      hitSlop={8}
                    >
                      <Icon name="delete" size={20} color={theme.colors.danger} />
                    </Pressable>
                  </View>
                </View>
              </Card>
            </Pressable>
          ))
        )}
      </ScreenScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pinned: { marginBottom: 4 },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center' },
});

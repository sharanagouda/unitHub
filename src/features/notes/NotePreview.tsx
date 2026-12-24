import { Pressable, StyleSheet, View } from 'react-native';
import type { NoteItem } from '@domain/notes';
import { useTheme } from '@ui/ThemeProvider';
import { Icon } from '@ui/components/Icon';
import { ThemedText } from '@ui/components/ThemedText';

interface Props {
  text: string;
  items: readonly NoteItem[];
  /** Lines of text to show before cutting off. */
  textLines: number;
  /** Checklist rows to show; the rest are counted. */
  maxItems: number;
  /** Tick or untick a row right here, without opening the note. */
  onToggleItem: (index: number) => void;
}

/** A note's text and checklist as shown in a list or on Home. */
export function NotePreview({ text, items, textLines, maxItems, onToggleItem }: Props) {
  const theme = useTheme();
  const shown = items.slice(0, maxItems);
  const more = items.length - shown.length;
  return (
    <View>
      {text ? (
        <ThemedText variant="body" numberOfLines={textLines}>
          {text}
        </ThemedText>
      ) : null}
      {shown.map((item, i) => (
        <Pressable
          key={i}
          onPress={() => onToggleItem(i)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: item.done }}
          accessibilityLabel={item.text}
          hitSlop={4}
          style={({ pressed }) => [styles.row, { marginTop: theme.spacing.xs, opacity: pressed ? 0.7 : 1 }]}
        >
          <Icon
            name={item.done ? 'checkBox' : 'checkBoxBlank'}
            size={20}
            color={item.done ? theme.colors.primary : theme.colors.textMuted}
          />
          <ThemedText
            variant="body"
            numberOfLines={1}
            style={item.done ? { ...styles.flex, ...styles.done, color: theme.colors.textMuted } : styles.flex}
          >
            {item.text}
          </ThemedText>
        </Pressable>
      ))}
      {more > 0 ? (
        <ThemedText variant="muted" style={{ marginTop: theme.spacing.xs }}>
          {`+${more}`}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  done: { textDecorationLine: 'line-through' },
});

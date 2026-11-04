import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../ThemeProvider';
import { ThemedText } from './ThemedText';

interface Props {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
}

export function ListRow({ title, subtitle, leading, trailing, onPress }: Props) {
  const theme = useTheme();

  const rowStyle = [
    styles.row,
    {
      backgroundColor: theme.colors.surface,
      borderColor: theme.colors.border,
      padding: theme.spacing.md,
      marginBottom: theme.spacing.sm,
      shadowOpacity: theme.mode === 'dark' ? 0.4 : 0.08,
    },
  ];

  const content = (
    <>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.main}>
        <ThemedText variant="body" numberOfLines={1}>
          {title}
        </ThemedText>
        {subtitle ? (
          <ThemedText variant="muted" numberOfLines={2}>
            {subtitle}
          </ThemedText>
        ) : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </>
  );

  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [...rowStyle, { opacity: pressed ? 0.85 : 1 }]}>
      {content}
    </Pressable>
  ) : (
    <View style={rowStyle}>{content}</View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4,
    elevation: 2,
  },
  leading: { marginRight: 12 },
  main: { flex: 1 },
  trailing: { marginLeft: 12, alignItems: 'flex-end' },
});

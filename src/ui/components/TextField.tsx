import { useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View, type KeyboardTypeOptions, type ViewStyle } from 'react-native';
import { useTheme } from '../ThemeProvider';
import { ThemedText } from './ThemedText';

interface Props {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string;
  keyboardType?: KeyboardTypeOptions;
  maxLength?: number;
  editable?: boolean;
  autoFocus?: boolean;
  /** A fixed leading element inside the bordered row, e.g. a "+91" country
   *  code — generalizes what AddTenantScreen's phone field needed. */
  prefix?: ReactNode;
  /** Applied to the outer container, e.g. extra marginTop between stacked
   *  fields that aren't separated by another field's own marginBottom. */
  style?: ViewStyle;
}

/**
 * The app's one shared labeled text input — label above, bordered row
 * (optional prefix + the input itself) at `theme.sizes.inputHeight`, error
 * text below. Replaces the bespoke, mutually-inconsistent input styling
 * AddTenantScreen and ProfileScreen each grew independently.
 */
export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  keyboardType,
  maxLength,
  editable = true,
  autoFocus,
  prefix,
  style,
}: Props) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error ? theme.colors.danger : focused ? theme.colors.primary : theme.colors.border;

  return (
    <View style={[{ marginBottom: theme.spacing.md }, style]}>
      <ThemedText variant="label" style={{ marginBottom: theme.spacing.xs }}>
        {label}
      </ThemedText>
      <View
        style={[
          styles.row,
          !editable && styles.disabled,
          {
            borderColor,
            height: theme.sizes.inputHeight,
            backgroundColor: theme.colors.surface,
            paddingHorizontal: theme.spacing.md,
          },
        ]}
      >
        {prefix}
        <TextInput
          style={[styles.input, { color: theme.colors.text, fontSize: theme.fontSize.md }]}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.textMuted}
          keyboardType={keyboardType}
          maxLength={maxLength}
          editable={editable}
          autoFocus={autoFocus}
        />
      </View>
      {error ? (
        <ThemedText variant="error" style={{ marginTop: theme.spacing.xs }}>
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 10 },
  disabled: { opacity: 0.5 },
  input: { flex: 1 },
});

import { Pressable, StyleSheet } from 'react-native';
import { CURRENCIES } from '@domain/money';
import { useCurrency } from '@i18n';
import { useTheme } from '../ThemeProvider';
import { ChipRows } from './ChipRows';
import { ThemedText } from './ThemedText';

/** "₹ INR", "$ USD", … — symbol and ISO code, since several share "$" or "Rs". Scrolls sideways in 3 rows. */
export function CurrencyPicker() {
  const theme = useTheme();
  const [code, setCode] = useCurrency();
  return (
    <ChipRows
      items={CURRENCIES}
      rows={3}
      renderItem={c => {
        const active = c.code === code;
        const symbol = c.symbol.trim();
        return (
          <Pressable
            key={c.code}
            onPress={() => setCode(c.code)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={c.code}
            hitSlop={4}
            style={[
              styles.chip,
              { borderColor: active ? theme.colors.primary : theme.colors.border },
              active && { backgroundColor: theme.colors.primary },
            ]}
          >
            <ThemedText variant="label" style={{ color: active ? theme.colors.onPrimary : theme.colors.text }}>
              {symbol === c.code ? c.code : `${symbol} ${c.code}`}
            </ThemedText>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  chip: { borderWidth: 1, borderRadius: 16, paddingVertical: 4, paddingHorizontal: 10 },
});

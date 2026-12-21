import { useEffect, useState, type ReactNode } from 'react';
import { Dimensions, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { ReactNativeZoomableView } from '@openspacelabs/react-native-zoomable-view';
import { useTheme } from '../ThemeProvider';
import { ThemedText } from './ThemedText';

interface Props {
  uris: string[];
  initialIndex: number;
  visible: boolean;
  onClose: () => void;
  /** Optional buttons under the image (e.g. Share / Delete). */
  actions?: ReactNode;
  /** Header text instead of "1 / N". */
  title?: string;
}

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

/**
 * Full-screen pinch-to-zoom image viewer — ports the pattern StockTrader
 * (a sibling project) already uses for its chart images: a transparent
 * Modal wrapping ReactNativeZoomableView around a contain-mode Image, same
 * maxZoom/minZoom/bindToBorders/doubleTapZoomToCenter props. Array-based so
 * callers with more than one photo (a repair's photoUrls) get swiping
 * between them for free, not just a single-image viewer.
 */
export function ZoomableImageViewer({ uris, initialIndex, visible, onClose, actions, title }: Props) {
  const theme = useTheme();
  const [index, setIndex] = useState(initialIndex);

  // This component stays mounted with `visible` toggling (not conditionally
  // rendered by the caller) — reset to the freshly-tapped thumbnail's index
  // each time it opens, since useState's initializer only runs once.
  useEffect(() => {
    if (visible) setIndex(initialIndex);
  }, [visible, initialIndex]);

  if (!visible || uris.length === 0) return null;
  const safeIndex = Math.min(index, uris.length - 1);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.overlay, { backgroundColor: theme.colors.background }]}>
        <View style={[styles.header, { paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.xl }]}>
          <ThemedText variant="subtitle">{title ?? `${safeIndex + 1} / ${uris.length}`}</ThemedText>
          <Pressable onPress={onClose} hitSlop={12}>
            <ThemedText variant="label" style={{ color: theme.colors.primary }}>
              ✕ Close
            </ThemedText>
          </Pressable>
        </View>

        <ReactNativeZoomableView
          maxZoom={5}
          minZoom={1}
          initialZoom={1}
          bindToBorders
          doubleTapZoomToCenter
          style={styles.content}
        >
          <Image source={{ uri: uris[safeIndex] }} resizeMode="contain" style={{ width: SCREEN_W, height: SCREEN_H * 0.8 }} />
        </ReactNativeZoomableView>

        {uris.length > 1 ? (
          <View style={[styles.footer, { gap: theme.spacing.md, paddingBottom: theme.spacing.xl }]}>
            <Pressable
              onPress={() => setIndex(i => (i - 1 + uris.length) % uris.length)}
              hitSlop={12}
              disabled={safeIndex === 0}
            >
              <ThemedText variant="label" style={{ color: safeIndex === 0 ? theme.colors.textMuted : theme.colors.primary }}>
                ‹ Prev
              </ThemedText>
            </Pressable>
            <Pressable
              onPress={() => setIndex(i => (i + 1) % uris.length)}
              hitSlop={12}
              disabled={safeIndex === uris.length - 1}
            >
              <ThemedText
                variant="label"
                style={{ color: safeIndex === uris.length - 1 ? theme.colors.textMuted : theme.colors.primary }}
              >
                Next ›
              </ThemedText>
            </Pressable>
          </View>
        ) : null}
        {actions ? (
          <View style={{ paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.xl }}>{actions}</View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  content: { flex: 1 },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
});

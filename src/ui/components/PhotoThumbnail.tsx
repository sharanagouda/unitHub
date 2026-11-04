import { Image, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../ThemeProvider';

interface Props {
  uri: string;
  onPress: () => void;
  size?: number;
}

/** A single read-only, remote-URL thumbnail — tap to open
 *  ZoomableImageViewer. Shared by RepairDetailScreen (a row of these),
 *  IssueListScreen and OwnerHomeScreen's open-issues list (one each, as a
 *  ListRow `leading`). Composing-time, removable, local-URI thumbnails are
 *  PhotoPicker's own concern, not this one. */
export function PhotoThumbnail({ uri, onPress, size = 48 }: Props) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress}>
      <Image
        source={{ uri }}
        style={[styles.thumb, { width: size, height: size, borderColor: theme.colors.border }]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  thumb: { borderRadius: 8, borderWidth: StyleSheet.hairlineWidth },
});

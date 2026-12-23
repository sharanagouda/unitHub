import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { launchCamera, launchImageLibrary, type Asset } from 'react-native-image-picker';
import { handlePhotoAccessError } from '@lib/photoAccess';
import { useTheme } from '../ThemeProvider';
import { QuickActionTile } from './QuickActionTile';
import { ThemedText } from './ThemedText';
import { ZoomableImageViewer } from './ZoomableImageViewer';
import { useT } from '@i18n';

export interface PickedPhoto {
  uri: string;
  type?: string;
  fileName?: string;
}

interface Props {
  photos: PickedPhoto[];
  onChange: (photos: PickedPhoto[]) => void;
  /** Defaults to 5 — matches repairDocSchema's photoUrls cap. */
  max?: number;
}

function assetToPhoto(asset: Asset): PickedPhoto | null {
  if (!asset.uri) return null;
  return {
    uri: asset.uri,
    ...(asset.type !== undefined ? { type: asset.type } : {}),
    ...(asset.fileName !== undefined ? { fileName: asset.fileName } : {}),
  };
}

/**
 * Optional, multiple (capped at `max`) photos for reporting an issue —
 * camera or gallery via react-native-image-picker, removable before
 * submit, tap a thumbnail to preview full-screen with pinch-zoom
 * (ZoomableImageViewer). This is the composing-time half; the read-only,
 * remote-URL half (after upload) is wired directly by each viewing screen
 * — see RepairDetailScreen/IssueListScreen/OwnerHomeScreen.
 */
export function PhotoPicker({ photos, onChange, max = 5 }: Props) {
  const theme = useTheme();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const remaining = max - photos.length;

  function addAssets(assets: Asset[] | undefined) {
    if (!assets) return;
    const next = assets
      .map(assetToPhoto)
      .filter((p): p is PickedPhoto => p !== null)
      .slice(0, remaining);
    onChange([...photos, ...next]);
  }

  async function handlePick(source: 'camera' | 'gallery') {
    setError(null);
    const response =
      source === 'camera'
        ? await launchCamera({ mediaType: 'photo', quality: 0.8 })
        : await launchImageLibrary({ mediaType: 'photo', quality: 0.8, selectionLimit: remaining });
    if (response.didCancel) return;
    if (handlePhotoAccessError(response, source)) return;
    if (response.errorMessage) {
      setError(response.errorMessage);
      return;
    }
    addAssets(response.assets);
  }

  function handleAddPress() {
    if (remaining <= 0) return;
    Alert.alert(t('photo.addTitle'), undefined, [
      { text: t('docs.camera'), onPress: () => handlePick('camera') },
      { text: t('docs.gallery'), onPress: () => handlePick('gallery') },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  }

  function removeAt(index: number) {
    onChange(photos.filter((_, i) => i !== index));
  }

  return (
    <View>
      {photos.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
          <View style={[styles.row, { gap: theme.spacing.sm }]}>
            {photos.map((photo, index) => (
              <View key={photo.uri} style={styles.thumbWrap}>
                <Pressable onPress={() => setViewerIndex(index)}>
                  <Image source={{ uri: photo.uri }} style={[styles.thumb, { borderColor: theme.colors.border }]} />
                </Pressable>
                <Pressable
                  onPress={() => removeAt(index)}
                  hitSlop={8}
                  style={[styles.removeBadge, { backgroundColor: theme.colors.danger }]}
                >
                  <ThemedText variant="label" style={{ color: theme.colors.onDanger }}>
                    ✕
                  </ThemedText>
                </Pressable>
              </View>
            ))}
          </View>
        </ScrollView>
      ) : null}

      {remaining > 0 ? (
        <View style={photos.length > 0 ? { marginTop: theme.spacing.sm } : undefined}>
          <QuickActionTile label={t('photo.add')} onPress={handleAddPress} />
        </View>
      ) : null}

      {error ? (
        <ThemedText variant="error" style={{ marginTop: theme.spacing.xs }}>
          {error}
        </ThemedText>
      ) : null}

      <ZoomableImageViewer
        uris={photos.map(p => p.uri)}
        initialIndex={viewerIndex ?? 0}
        visible={viewerIndex !== null}
        onClose={() => setViewerIndex(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // flexGrow: 0 — same identical reasoning as every other horizontal
  // ScrollView in this app (see ExpenseListScreen.tsx's chipScroll).
  scroll: { flexGrow: 0 },
  row: { flexDirection: 'row' },
  thumbWrap: { position: 'relative' },
  thumb: { width: 64, height: 64, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth },
  removeBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

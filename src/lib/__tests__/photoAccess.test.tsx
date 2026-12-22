import { Alert, Linking } from 'react-native';
import { handlePhotoAccessError } from '../photoAccess';

describe('handlePhotoAccessError', () => {
  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  });

  it('a denied camera offers to open Settings', () => {
    expect(handlePhotoAccessError({ errorCode: 'permission' }, 'camera')).toBe(true);
    const [title, , buttons] = jest.mocked(Alert.alert).mock.calls[0]!;
    expect(title).toBe('Allow camera access');
    buttons!.find(b => b.text === 'Open Settings')!.onPress!();
    expect(Linking.openSettings).toHaveBeenCalled();
  });

  it('a denied gallery asks for photo access', () => {
    handlePhotoAccessError({ errorCode: 'permission' }, 'gallery');
    expect(jest.mocked(Alert.alert).mock.calls[0]![0]).toBe('Allow photo access');
  });

  it('no camera points to the gallery; anything else is left to the caller', () => {
    expect(handlePhotoAccessError({ errorCode: 'camera_unavailable' }, 'camera')).toBe(true);
    expect(handlePhotoAccessError({ errorCode: 'others', errorMessage: 'x' }, 'camera')).toBe(false);
    expect(handlePhotoAccessError({ assets: [] }, 'gallery')).toBe(false);
  });
});

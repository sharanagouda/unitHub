import { act, create } from 'react-test-renderer';
import { ScrollView, Text } from 'react-native';
import { ScreenPaddingContext } from '../Screen';
import { ScreenScrollView } from '../ScreenScrollView';

function render(bleedTop?: boolean) {
  let r!: ReturnType<typeof create>;
  act(() => {
    r = create(
      <ScreenPaddingContext.Provider value={{ top: 20, bottom: 34 }}>
        <ScreenScrollView {...(bleedTop === undefined ? {} : { bleedTop })}>
          <Text>row</Text>
        </ScreenScrollView>
      </ScreenPaddingContext.Provider>,
    );
  });
  return r.root.findByType(ScrollView).props;
}

describe('ScreenScrollView', () => {
  it("extends over the Screen's padding and gives it back to the content, so rows scroll up to the bars", () => {
    const props = render();
    expect(JSON.stringify(props.style)).toContain('"marginTop":-20');
    expect(JSON.stringify(props.style)).toContain('"marginBottom":-34');
    expect(JSON.stringify(props.contentContainerStyle)).toContain('"paddingTop":20');
    expect(JSON.stringify(props.contentContainerStyle)).toContain('"paddingBottom":34');
  });

  it('bleedTop={false} leaves the top alone, for a list below chips or a caption', () => {
    const props = render(false);
    expect(JSON.stringify(props.style)).toContain('"marginTop":0');
    expect(JSON.stringify(props.style)).toContain('"marginBottom":-34');
  });
});

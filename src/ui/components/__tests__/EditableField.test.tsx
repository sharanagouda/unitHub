import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TestProviders } from '../../../features/testUtils/providers';
import { EditableField } from '../EditableField';
import { TextField } from '../TextField';

function render(el: React.ReactElement): ReactTestRenderer {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(<TestProviders>{el}</TestProviders>);
  });
  return r;
}

describe('EditableField focus', () => {
  it('focuses its field when opened with the pencil, so typing lands there', () => {
    const r = render(<EditableField label="PAN (optional)" value="" onSave={() => Promise.resolve()} />);
    act(() => r.root.findByProps({ accessibilityLabel: 'Edit pan (optional)' }).props.onPress());
    expect(r.root.findByType(TextField).props.autoFocus).toBe(true);
  });

  it("doesn't grab the keyboard when it simply starts open", () => {
    const r = render(<EditableField label="Display name" value="" startEditing onSave={() => Promise.resolve()} />);
    expect(r.root.findByType(TextField).props.autoFocus).toBe(false);
  });
});

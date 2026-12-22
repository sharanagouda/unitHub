import type { ComponentProps } from 'react';
import { act, create } from 'react-test-renderer';
import { Text, TextInput } from 'react-native';
import { Icon } from '../Icon';
import { ThemedText } from '../ThemedText';
import { TextField } from '../TextField';
import { TestProviders } from '../../../features/testUtils/providers';

function render(props: Partial<ComponentProps<typeof TextField>> = {}) {
  const onChangeText = jest.fn();
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(
      <TestProviders>
        <TextField label="Tenant name" value="" onChangeText={onChangeText} {...props} />
      </TestProviders>,
    );
  });
  return { renderer, onChangeText };
}

describe('TextField', () => {
  it('shows the label and renders exactly one native TextInput', () => {
    const { renderer } = render({ label: 'Phone number' });
    const text = renderer.root
      .findAllByType(ThemedText)
      .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
      .join(' | ');
    expect(text).toContain('Phone number');
    expect(renderer.root.findAllByType(TextInput)).toHaveLength(1);
  });

  it('calls onChangeText as the user types', () => {
    const { renderer, onChangeText } = render();
    const input = renderer.root.findByType(TextInput);
    act(() => input.props.onChangeText('Meena Rao'));
    expect(onChangeText).toHaveBeenCalledWith('Meena Rao');
  });

  it('shows an error message when given one', () => {
    const { renderer } = render({ error: 'Required' });
    const text = renderer.root
      .findAllByType(ThemedText)
      .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
      .join(' | ');
    expect(text).toContain('Required');
  });

  it('renders a prefix node inside the input row', () => {
    const { renderer } = render({ prefix: <Text>+91</Text> });
    const text = renderer.root
      .findAllByType(Text)
      .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
      .join(' | ');
    expect(text).toContain('+91');
  });

  it('marks the input non-editable when editable is false', () => {
    const { renderer } = render({ editable: false });
    expect(renderer.root.findByType(TextInput).props.editable).toBe(false);
  });

  it('hides a password by default behind a closed eye, and the eye toggles it', () => {
    const { renderer } = render({ label: 'Password', secureTextEntry: true });
    const input = () => renderer.root.findByType(TextInput);
    const eye = () => renderer.root.findByType(Icon);
    expect(input().props.secureTextEntry).toBe(true);
    expect(eye().props.name).toBe('eyeOff');
    act(() => renderer.root.findByProps({ accessibilityLabel: 'Show Password' }).props.onPress());
    expect(input().props.secureTextEntry).toBe(false);
    expect(eye().props.name).toBe('eye');
  });

  it('shows no eye on a normal field', () => {
    const { renderer } = render();
    expect(renderer.root.findAllByType(Icon)).toHaveLength(0);
  });
});

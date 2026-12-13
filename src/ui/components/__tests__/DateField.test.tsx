import { useState } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { ThemedText } from '../ThemedText';
import { DateField } from '../DateField';
import { TestProviders } from '../../../features/testUtils/providers';

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <DateField label="Date" value={value} onChangeText={setValue} />;
}

function render(initial?: string) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <Harness {...(initial !== undefined ? { initial } : {})} />
      </TestProviders>,
    );
  });
  return renderer;
}

function input(renderer: ReactTestRenderer) {
  const i = renderer.root.findAllByType(TextInput)[0];
  if (!i) throw new Error('No TextInput found');
  return i;
}

function type(renderer: ReactTestRenderer, text: string) {
  act(() => input(renderer).props.onChangeText(text));
}

function displayValue(renderer: ReactTestRenderer): string {
  return input(renderer).props.value as string;
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(ThemedText)
    .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
    .join(' | ');
}

describe('DateField', () => {
  it('shows an empty field with a DD/MM/YYYY placeholder when there is no value', () => {
    const renderer = render();
    expect(input(renderer).props.placeholder).toBe('DD/MM/YYYY');
    expect(displayValue(renderer)).toBe('');
  });

  it('displays a prefilled ISO value as DD/MM/YYYY', () => {
    const renderer = render('2026-10-01');
    expect(displayValue(renderer)).toBe('01/10/2026');
  });

  it('auto-inserts "/" after the 2nd and 4th digits as you type', () => {
    const renderer = render();
    type(renderer, '0');
    expect(displayValue(renderer)).toBe('0');
    type(renderer, '01');
    expect(displayValue(renderer)).toBe('01');
    type(renderer, '011');
    expect(displayValue(renderer)).toBe('01/1');
    type(renderer, '0110');
    expect(displayValue(renderer)).toBe('01/10');
    type(renderer, '011020');
    expect(displayValue(renderer)).toBe('01/10/20');
  });

  it('strips any non-digit the user types or pastes', () => {
    const renderer = render();
    type(renderer, '01/10-2026abc');
    expect(displayValue(renderer)).toBe('01/10/2026');
  });

  it('caps input at 8 digits (DDMMYYYY)', () => {
    const renderer = render();
    type(renderer, '011020269999');
    expect(displayValue(renderer)).toBe('01/10/2026');
  });

  it('emits the ISO date only once all 8 digits form a valid date', () => {
    const renderer = render();
    type(renderer, '0110202');
    expect(allText(renderer)).not.toContain('Enter a valid date');

    type(renderer, '01102026');
    // The parent's onChangeText received '2026-10-01' and re-rendered the
    // field with that as its (now externally-confirmed) value — still
    // shown correctly, no error.
    expect(displayValue(renderer)).toBe('01/10/2026');
    expect(allText(renderer)).not.toContain('Enter a valid date');
  });

  it('shows an error and withholds the value for a day over 31', () => {
    const renderer = render();
    type(renderer, '32102026');
    expect(allText(renderer)).toContain('Enter a valid date');
  });

  it('shows an error and withholds the value for a month over 12', () => {
    const renderer = render();
    type(renderer, '01132026');
    expect(allText(renderer)).toContain('Enter a valid date');
  });

  it('shows an error and withholds the value for a year at or below 2000', () => {
    const renderer = render();
    type(renderer, '01101999');
    expect(allText(renderer)).toContain('Enter a valid date');
  });

  it('accepts day 31 and month 12 at the boundary', () => {
    const renderer = render();
    type(renderer, '31122026');
    expect(allText(renderer)).not.toContain('Enter a valid date');
  });

  it('does not wipe out what the user is still typing while the date is incomplete', () => {
    const renderer = render();
    type(renderer, '0');
    type(renderer, '01');
    type(renderer, '011');
    // Each keystroke emits '' upward (incomplete), which must not bounce
    // back and clear the in-progress display.
    expect(displayValue(renderer)).toBe('01/1');
  });

  it('lets the user correct an invalid date by continuing to type over it', () => {
    const renderer = render();
    type(renderer, '32102026'); // invalid — day 32
    expect(allText(renderer)).toContain('Enter a valid date');

    // Clear and retype a valid one.
    type(renderer, '');
    type(renderer, '01102026');
    expect(allText(renderer)).not.toContain('Enter a valid date');
    expect(displayValue(renderer)).toBe('01/10/2026');
  });

  describe('editing inside an already-typed date (segment-aware)', () => {
    it('deleting a day digit keeps month and year where they are — not "11/22/026"', () => {
      const renderer = render('2026-12-13');
      expect(displayValue(renderer)).toBe('13/12/2026');
      type(renderer, '1/12/2026'); // cursor after "13", backspace
      expect(displayValue(renderer)).toBe('1/12/2026');
    });

    it('accepts and pads a one-digit day, and retyping the digit restores the full date', () => {
      const values: string[] = [];
      function Spy() {
        const [v, setV] = useState('2026-12-13');
        return (
          <DateField
            label="Date"
            value={v}
            onChangeText={next => {
              values.push(next);
              setV(next);
            }}
          />
        );
      }
      let renderer!: ReactTestRenderer;
      act(() => {
        renderer = create(
          <TestProviders>
            <Spy />
          </TestProviders>,
        );
      });
      type(renderer, '1/12/2026');
      expect(values.at(-1)).toBe('2026-12-01');
      type(renderer, '14/12/2026');
      expect(displayValue(renderer)).toBe('14/12/2026');
      expect(values.at(-1)).toBe('2026-12-14');
    });

    it('editing the month leaves the day and year alone', () => {
      const renderer = render('2026-12-13');
      type(renderer, '13/1/2026');
      expect(displayValue(renderer)).toBe('13/1/2026');
      type(renderer, '13/11/2026');
      expect(displayValue(renderer)).toBe('13/11/2026');
    });

    it('a 3rd digit typed into a full part is dropped, never pushed into the next part', () => {
      const renderer = render('2026-12-13');
      type(renderer, '134/12/2026');
      expect(displayValue(renderer)).toBe('13/12/2026');
    });

    it('backspacing over a "/" deletes the digit before it', () => {
      const renderer = render('2026-12-13');
      type(renderer, '1312/2026'); // first "/" removed
      expect(displayValue(renderer)).toBe('1/12/2026');
      type(renderer, '1/122026'); // second "/" removed
      expect(displayValue(renderer)).toBe('1/1/2026');
    });

    it('still flows forward while typing at the end', () => {
      const renderer = render();
      type(renderer, '13/12');
      type(renderer, '13/122');
      expect(displayValue(renderer)).toBe('13/12/2');
    });

    it('backspacing the last digit of a part drops the trailing "/"', () => {
      const renderer = render();
      type(renderer, '13/12/2');
      type(renderer, '13/12/');
      expect(displayValue(renderer)).toBe('13/12');
      type(renderer, '13/1');
      type(renderer, '13/');
      expect(displayValue(renderer)).toBe('13');
    });
  });
});

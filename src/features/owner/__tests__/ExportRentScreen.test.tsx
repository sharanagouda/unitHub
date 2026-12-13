import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import RNShare from 'react-native-share';
import { calendarDate } from '@domain/dates';
import { XLSX_MIME } from '@lib/xlsx';
import { DateField } from '@ui/components/DateField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeTenancy } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { ExportRentScreen, quickRanges } from '../ExportRentScreen';

function render() {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TestProviders>
        <ExportRentScreen uid="owner1" />
      </TestProviders>,
    );
  });
  return renderer;
}

const button = (r: ReactTestRenderer) => r.root.findByType(ThemedButton);
const dateField = (r: ReactTestRenderer, label: string) => r.root.findAllByType(DateField).find(f => f.props.label === label)!;
function pressText(r: ReactTestRenderer, text: string) {
  const node = r.root.find(
    (n: ReactTestInstance) => typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === text),
  );
  act(() => node.props.onPress());
}

describe('quickRanges', () => {
  it('builds month and Indian financial-year ranges', () => {
    const ranges = Object.fromEntries(quickRanges(calendarDate('2026-12-13')).map(q => [q.label, q.range]));
    expect(ranges['This month']).toEqual(['2026-12-01', '2026-12-13']);
    expect(ranges['Last month']).toEqual(['2026-11-01', '2026-11-30']);
    expect(ranges['This FY']).toEqual(['2026-04-01', '2026-12-13']);
    expect(ranges['Last FY']).toEqual(['2025-04-01', '2026-03-31']);
  });

  it('puts January–March in the financial year that began the previous April', () => {
    const ranges = Object.fromEntries(quickRanges(calendarDate('2027-02-10')).map(q => [q.label, q.range]));
    expect(ranges['This FY']).toEqual(['2026-04-01', '2027-02-10']);
  });
});

describe('ExportRentScreen', () => {
  beforeEach(() => jest.mocked(RNShare.open).mockClear());

  it('shares an .xlsx file for the chosen range', async () => {
    installFakeFirestore({ tenancies: [fakeTenancy()], rentPeriods: [], rentPayments: [], units: [], properties: [] });
    const r = render();
    pressText(r, 'Last month');
    expect(button(r).props.title).toBe('Download Excel');
    await act(async () => {
      await button(r).props.onPress();
    });
    expect(RNShare.open).toHaveBeenCalledWith(
      expect.objectContaining({
        type: XLSX_MIME,
        url: expect.stringMatching(/^data:application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet;base64,UEsDB/),
        filename: expect.stringMatching(/^UnitHub-rent-\d{4}-\d{2}-01-to-\d{4}-\d{2}-\d{2}$/),
      }),
    );
  });

  it('blocks a From date after the To date', () => {
    installFakeFirestore({ tenancies: [], rentPeriods: [], rentPayments: [], units: [], properties: [] });
    const r = render();
    act(() => dateField(r, 'From').props.onChangeText('2030-01-01'));
    expect(button(r).props.disabled).toBe(true);
    expect(r.root.findAllByType(ThemedText).some(t => t.props.children === '"From" must be on or before "To".')).toBe(true);
  });

  it('disables download while a date is incomplete', () => {
    installFakeFirestore({ tenancies: [], rentPeriods: [], rentPayments: [], units: [], properties: [] });
    const r = render();
    act(() => dateField(r, 'To').props.onChangeText(''));
    expect(button(r).props.disabled).toBe(true);
  });
});

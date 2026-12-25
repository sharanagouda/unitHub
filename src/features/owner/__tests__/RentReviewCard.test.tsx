import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { addMonths, todayIST } from '@domain/dates';
import type { TenancyDoc } from '@data/schemas/tenancy';
import { ThemedText } from '@ui/components/ThemedText';
import { fakeTenancy } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { RentReviewCard } from '../RentReviewCard';

function render(tenancies: TenancyDoc[], onOpen = jest.fn()) {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <RentReviewCard tenancies={tenancies} onOpen={onOpen} />
      </TestProviders>,
    );
  });
  const text = () =>
    r.root
      .findAllByType(ThemedText)
      .map(n => (typeof n.props.children === 'string' ? n.props.children : ''))
      .join(' | ');
  return { r, text, onOpen };
}

const since = (months: number) => [{ effectiveFrom: addMonths(todayIST(), -months), rentPaise: 1_800_000 }];

describe('RentReviewCard (DECISIONS #30)', () => {
  it('renders nothing while rent changed within 11 months', () => {
    const { text } = render([fakeTenancy({ id: 't1', rentRevisions: since(6) }) as TenancyDoc]);
    expect(text()).toBe('');
  });

  it('lists rent unchanged for 11 months, opens Change rent on tap, and hides it on Later', () => {
    const { r, text, onOpen } = render([fakeTenancy({ id: 'tr1', tenantName: 'Rahul', rentRevisions: since(12) }) as TenancyDoc]);
    expect(text()).toContain('Rent to review');
    expect(text()).toContain('Rahul');
    const pressables = () => r.root.findAll(n => typeof n.props.onPress === 'function' && n.props.accessibilityRole !== 'button');
    act(() => pressables()[0]!.props.onPress());
    expect(onOpen).toHaveBeenCalledWith('tr1');
    const later = r.root.find(n => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function');
    act(() => later.props.onPress());
    expect(text()).toBe('');
  });
});

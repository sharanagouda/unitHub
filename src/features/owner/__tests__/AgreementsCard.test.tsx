import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { addDays, todayIST } from '@domain/dates';
import type { TenancyDoc } from '@data/schemas/tenancy';
import { ThemedText } from '@ui/components/ThemedText';
import { fakeTenancy } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { AgreementsCard } from '../AgreementsCard';

function render(tenancies: TenancyDoc[], onOpen = jest.fn()) {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <AgreementsCard tenancies={tenancies} onOpen={onOpen} />
      </TestProviders>,
    );
  });
  const text = r.root.findAllByType(ThemedText).map(n => (typeof n.props.children === 'string' ? n.props.children : '')).join(' | ');
  return { r, text, onOpen };
}

describe('AgreementsCard', () => {
  it('renders nothing when no agreement is due', () => {
    const { text } = render([fakeTenancy({ id: 't1', agreementEndDate: addDays(todayIST(), 90) }) as TenancyDoc]);
    expect(text).toBe('');
  });

  it('lists an agreement ending within a month and opens it on tap', () => {
    const { r, text, onOpen } = render([fakeTenancy({ id: 't1', tenantName: 'Rahul', agreementEndDate: addDays(todayIST(), 10) }) as TenancyDoc]);
    expect(text).toContain('Agreements to renew');
    expect(text).toContain('Rahul');
    expect(text).toContain('ends in 10 days');
    act(() => r.root.findAll(n => typeof n.props.onPress === 'function')[0]!.props.onPress());
    expect(onOpen).toHaveBeenCalledWith('t1');
  });
});

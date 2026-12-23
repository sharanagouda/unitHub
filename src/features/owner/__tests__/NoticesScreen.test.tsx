import { Alert } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { deleteDoc, setDoc } from '@react-native-firebase/firestore';
import { TextField } from '@ui/components/TextField';
import { ThemedButton } from '@ui/components/ThemedButton';
import { ThemedText } from '@ui/components/ThemedText';
import { installFakeFirestore } from '../../testUtils/fakeFirestore';
import { fakeProperty, fakeTenancy, fakeUnit } from '../../testUtils/fixtures';
import { TestProviders } from '../../testUtils/providers';
import { NoticesScreen } from '../NoticesScreen';

function render(): ReactTestRenderer {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <TestProviders>
        <NoticesScreen route={{ params: { propertyId: 'prop1' } }} uid="owner1" />
      </TestProviders>,
    );
  });
  return r;
}
const texts = (r: ReactTestRenderer) =>
  r.root.findAllByType(ThemedText).map(t => [t.props.children].flat().join('')).join(' | ');
const button = (r: ReactTestRenderer, title: string) =>
  r.root.findAllByType(ThemedButton).find(b => b.props.title === title);

const units = [fakeUnit({ id: 'u1' }), fakeUnit({ id: 'u2' }), fakeUnit({ id: 'u9', propertyId: 'prop2' })];

describe('NoticesScreen', () => {
  afterEach(() => jest.restoreAllMocks());

  it("sends to the property's linked tenants only", async () => {
    installFakeFirestore({
      properties: [fakeProperty()],
      units,
      tenancies: [
        fakeTenancy({ id: 't1', unitId: 'u1', tenantUserId: 'a' }),
        fakeTenancy({ id: 't2', unitId: 'u2', tenantUserId: 'b' }),
        fakeTenancy({ id: 't3', unitId: 'u2', tenantUserId: null }), // not linked
        fakeTenancy({ id: 't4', unitId: 'u9', tenantUserId: 'other' }), // other property
      ],
      notices: [],
    });
    const r = render();
    expect(texts(r)).toContain('Shanti Residency');
    act(() => r.root.findByType(TextField).props.onChangeText('  Water off Tuesday 10–2  '));
    await act(async () => button(r, 'Send to 2 tenants')!.props.onPress());

    expect(setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: expect.stringMatching(/^notices\//) }),
      expect.objectContaining({ ownerId: 'owner1', propertyId: 'prop1', message: 'Water off Tuesday 10–2', tenantUserIds: ['a', 'b'] }),
    );
    expect(r.root.findByType(TextField).props.value).toBe('');
  });

  it('sends to the ticked tenants only, and All tenants ticks or clears everyone', async () => {
    installFakeFirestore({
      properties: [fakeProperty()],
      units,
      tenancies: [
        fakeTenancy({ id: 't1', unitId: 'u1', tenantUserId: 'a', tenantName: 'Ravi' }),
        fakeTenancy({ id: 't2', unitId: 'u2', tenantUserId: 'b', tenantName: 'Neha' }),
      ],
      notices: [],
    });
    const r = render();
    const checkbox = (label: string) =>
      r.root.find(n => n.props.accessibilityRole === 'checkbox' && n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
    const boxes = () =>
      r.root
        .findAll(n => n.props.accessibilityRole === 'checkbox' && typeof n.props.onPress === 'function')
        .filter((n, i, all) => all.findIndex(m => m.props.accessibilityLabel === n.props.accessibilityLabel) === i);
    // "All tenants" plus one row per linked tenant.
    expect(boxes()).toHaveLength(3);
    const [, first] = boxes();

    act(() => r.root.findByType(TextField).props.onChangeText('Lift service Friday'));
    act(() => first!.props.onPress());
    expect(checkbox('All tenants').props.accessibilityState).toEqual({ checked: false });
    await act(async () => button(r, 'Send to 1 tenant')!.props.onPress());
    expect(setDoc).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ tenantUserIds: ['b'] }));

    act(() => checkbox('All tenants').props.onPress()); // ticks everyone again
    expect(button(r, 'Send to 2 tenants')).toBeDefined();
    act(() => checkbox('All tenants').props.onPress()); // clears everyone
    expect(button(r, 'Choose at least one tenant')!.props.disabled).toBe(true);
  });

  it("names tenants who haven't linked the app, so the count makes sense", () => {
    installFakeFirestore({
      properties: [fakeProperty()],
      units,
      tenancies: [
        fakeTenancy({ id: 't1', unitId: 'u1', tenantUserId: 'a', tenantName: 'Ravi' }),
        fakeTenancy({ id: 't2', unitId: 'u2', tenantUserId: null, tenantName: 'Neha' }),
      ],
      notices: [],
    });
    const r = render();
    expect(button(r, 'Send to 1 tenant')).toBeDefined();
    expect(texts(r)).toMatch(/Not on the app yet, so they won't get it: Neha/);
  });

  it('asks for text before sending', async () => {
    installFakeFirestore({ properties: [fakeProperty()], units, tenancies: [fakeTenancy({ unitId: 'u1' })], notices: [] });
    const r = render();
    await act(async () => button(r, 'Send to 1 tenant')!.props.onPress());
    expect(setDoc).not.toHaveBeenCalled();
    expect(texts(r)).toContain('Write the notice first.');
  });

  it('explains when no tenant here has linked the app', () => {
    installFakeFirestore({ properties: [fakeProperty()], units, tenancies: [fakeTenancy({ unitId: 'u1', tenantUserId: null })], notices: [] });
    const r = render();
    expect(texts(r)).toContain("there's no one to send a notice to");
    expect(r.root.findAllByType(TextField)).toHaveLength(0);
  });

  it('lists sent notices and deletes one after confirming', async () => {
    installFakeFirestore({
      properties: [fakeProperty()],
      units,
      tenancies: [fakeTenancy({ unitId: 'u1' })],
      notices: [
        { id: 'n1', ownerId: 'owner1', propertyId: 'prop1', message: 'Pest control Saturday', tenantUserIds: ['a', 'b'], createdAt: { toDate: () => new Date('2026-12-20T05:00:00Z') } },
      ],
    });
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => {
      buttons?.find(b => b.text === 'Delete')?.onPress?.();
    });
    const r = render();
    expect(texts(r)).toContain('Pest control Saturday');
    expect(texts(r)).toContain('20 Dec 2026 · 2 tenants');

    const del = r.root.findAll(n => typeof n.props.onPress === 'function' && n.findAllByType(ThemedText).some(t => t.props.children === 'Delete'))[0]!;
    await act(async () => del.props.onPress());
    expect(deleteDoc).toHaveBeenCalledWith(expect.objectContaining({ path: 'notices/n1' }));
  });
});

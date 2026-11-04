import { greeting } from '../greeting';

describe('greeting', () => {
  it('says good morning before noon', () => {
    expect(greeting(0)).toBe('Good morning');
    expect(greeting(11)).toBe('Good morning');
  });

  it('says good afternoon from noon to before 5pm', () => {
    expect(greeting(12)).toBe('Good afternoon');
    expect(greeting(16)).toBe('Good afternoon');
  });

  it('says good evening from 5pm onward', () => {
    expect(greeting(17)).toBe('Good evening');
    expect(greeting(23)).toBe('Good evening');
  });
});

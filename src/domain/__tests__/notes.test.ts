import { checklistProgress, cleanItems, isEmptyNote, NOTE_ITEM_MAX, sortNotes } from '../notes';

describe('sortNotes', () => {
  const at = (iso: string) => new Date(iso);
  it('puts pinned notes first, then the most recently changed, with a just-saved one on top', () => {
    const sorted = sortNotes([
      { id: 'old', pinned: false, updatedAt: at('2026-12-01T00:00:00Z') },
      { id: 'pinnedOld', pinned: true, updatedAt: at('2026-11-01T00:00:00Z') },
      { id: 'new', pinned: false, updatedAt: at('2026-12-20T00:00:00Z') },
      { id: 'saving', pinned: false, updatedAt: null },
    ]);
    expect(sorted.map(n => n.id)).toEqual(['pinnedOld', 'saving', 'new', 'old']);
  });
});

describe('cleanItems', () => {
  it('trims rows, drops blank ones and caps their length', () => {
    expect(
      cleanItems([
        { text: '  Milk ', done: true },
        { text: '   ', done: false },
        { text: 'x'.repeat(NOTE_ITEM_MAX + 5), done: false },
      ]),
    ).toEqual([
      { text: 'Milk', done: true },
      { text: 'x'.repeat(NOTE_ITEM_MAX), done: false },
    ]);
  });
});

describe('isEmptyNote / checklistProgress', () => {
  it('treats whitespace and blank rows as empty', () => {
    expect(isEmptyNote('  ', [{ text: ' ', done: false }])).toBe(true);
    expect(isEmptyNote('', [{ text: 'Bread', done: false }])).toBe(false);
    expect(isEmptyNote('Call plumber', [])).toBe(false);
  });

  it('counts ticked rows, or null for a text note', () => {
    expect(checklistProgress([{ text: 'a', done: true }, { text: 'b', done: false }])).toBe('1/2');
    expect(checklistProgress([])).toBeNull();
  });
});

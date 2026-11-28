import { describe, expect, it } from 'vitest';
import { zoteroToCsl } from '../src/zotero/client';

describe('zoteroToCsl', () => {
  it('maps a book section with creators, container and dates', () => {
    const csl = zoteroToCsl({
      key: 'K1', itemType: 'bookSection', title: 'Of Passage', bookTitle: 'Dart Essays', date: '2019-05-02',
      pages: '12-30', publisher: 'OUP', place: 'Oxford',
      creators: [{ creatorType: 'author', firstName: 'Ann', lastName: 'Yeung' }, { creatorType: 'editor', name: 'The Board' }],
    } as never);
    expect(csl).toMatchObject({
      id: 'K1', type: 'chapter', title: 'Of Passage', 'container-title': 'Dart Essays', page: '12-30',
      author: [{ family: 'Yeung', given: 'Ann' }], editor: [{ literal: 'The Board' }],
      issued: { 'date-parts': [[2019, 5, 2]] },
    });
  });
  it('handles year-only and unparseable dates', () => {
    expect(zoteroToCsl({ key: 'a', itemType: 'book', date: '1998' } as never).issued).toEqual({ 'date-parts': [[1998]] });
    expect(zoteroToCsl({ key: 'a', itemType: 'book', date: 'n.d.' } as never).issued).toEqual({ literal: 'n.d.' });
  });
});

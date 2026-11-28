import { describe, expect, it } from 'vitest';
import { splitBulk, fragmentMatchesQuote } from '../src/library/intake';
import { renderMarkers } from '../src/render/markers';
import { collectFragments } from '../src/editor/extensions';
import { defaultRecipe, defaultVoiceProfile } from '../src/model/types';

describe('bulk split', () => {
  it('splits on blank lines and reads page numbers', () => {
    const r = splitBulk('p. 47 The sea was calm.\n\n(12) A second one.\n\nThird one. (p. 9)\n\nNo page here.');
    expect(r.map((c) => c.locator)).toEqual(['47', '12', '9', undefined]);
    expect(r[0].text).toBe('The sea was calm.');
    expect(r[2].text).toBe('Third one.');
  });
  it('does not mistake a leading number in prose for a page', () => {
    expect(splitBulk('1984 was a year.')[0].locator).toBeUndefined();
  });
  it('supports a custom delimiter', () => {
    expect(splitBulk('a --- b --- c', '---').map((c) => c.text)).toEqual(['a', 'b', 'c']);
  });
});

describe('partial quote matching', () => {
  const q = 'The quick brown fox jumps over the lazy dog.';
  it('accepts trims, ellipses and bracketed interpolations', () => {
    expect(fragmentMatchesQuote('quick brown fox', q)).toBe(true);
    expect(fragmentMatchesQuote('The quick … lazy dog', q)).toBe(true);
    expect(fragmentMatchesQuote('The quick [red] fox jumps', q)).toBe(true);
  });
  it('flags text that is not in the quote', () => {
    expect(fragmentMatchesQuote('the slow brown fox', q)).toBe(false);
    expect(fragmentMatchesQuote('dog lazy the', q)).toBe(false);
  });
});

describe('marker rendering', () => {
  const v = defaultVoiceProfile(0);
  it('swaps colour channels out in B&W', () => {
    const r = { ...defaultRecipe(), channels: ['color', 'symbol'] as never, bwChannels: ['underline', 'symbol'] as never };
    expect(renderMarkers(v, r, 'color').style.color).toBe(v.color);
    const bw = renderMarkers(v, r, 'bw');
    expect(bw.style.color).toBeUndefined();
    expect(bw.style.textDecorationStyle).toBe(v.underline);
    expect(bw.symbol).toBe(v.symbol);
  });
});

describe('fragment collection', () => {
  const t = (text: string, sid?: string, loc?: string) => ({
    type: 'text', text, ...(sid ? { marks: [{ type: 'voice', attrs: { sourceId: sid, quoteId: null, locator: loc ?? null } }] } : {}),
  });
  it('groups adjacent runs and separates by source, locator and notes', () => {
    const doc = { type: 'doc', content: [
      { type: 'paragraph', content: [t('mine '), t('one ', 'a', '3'), t('two', 'a', '3'), t(' x '), t('three', 'b'), { type: 'note', attrs: { text: 'n' } }, t('four', 'b')] },
      { type: 'paragraph', content: [t('five', 'a', '4')] },
    ] };
    const f = collectFragments(doc);
    expect(f.map((x) => [x.sourceId, x.text, x.paragraph])).toEqual([
      ['a', 'one two', 1], ['b', 'three', 1], ['b', 'four', 1], ['a', 'five', 2],
    ]);
  });
});

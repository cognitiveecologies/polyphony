import { describe, expect, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { buildDocumentHtml } from '../src/export/html';
import { buildBibliography, formatCitations } from '../src/apparatus/engine';
import { defaultApparatus, defaultRecipe, defaultVoiceProfile, type CitationStyleId, type PolyphonyDocument, type Project, type Source } from '../src/model/types';

const now = '2026-01-01';
const mk = (id: string, family: string, given: string, title: string, year: number, i: number): Source => ({
  id, createdAt: now, updatedAt: now,
  csl: { id, type: 'book', title, author: [{ family, given }], issued: { 'date-parts': [[year]] }, publisher: 'Knopf', 'publisher-place': 'New York' },
  voice: { ...defaultVoiceProfile(i), siglum: family.slice(0, 2) },
});
const sources = [mk('s1', 'Carson', 'Anne', 'Autobiography of Red', 1998, 0), mk('s2', 'Woolf', 'Virginia', 'The Waves', 1931, 1)];
const voice = (sid: string, loc: string) => ({ type: 'voice', attrs: { sourceId: sid, quoteId: null, locator: loc } });
const t = (text: string, m?: object) => ({ type: 'text', text, ...(m ? { marks: [m] } : {}) });
const content = { type: 'doc', content: [{ type: 'paragraph', content: [
  t('Start '), t('everything that exists', voice('s1', '12')), t(' and '), t('the waves broke', voice('s2', '231')),
  { type: 'note', attrs: { text: 'My own note.' } }, { type: 'citation', attrs: { sourceId: 's1', locator: '14', prefix: '', suffix: '' } },
] }] };
const project: Project = { id: 'p', name: 'P', sources, quotes: [], documentOrder: ['d'], createdAt: now, updatedAt: now };
const mkDoc = (style: CitationStyleId, patch: object = {}): PolyphonyDocument => ({
  id: 'd', title: 'Test', content, order: 0, createdAt: now, updatedAt: now,
  recipe: { ...defaultRecipe(), channels: ['color', 'symbol', 'sigla'] },
  apparatus: { ...defaultApparatus(), style, ...patch },
});

describe('apparatus in each citation style', () => {
  for (const style of ['chicago-notes-bibliography', 'chicago-author-date', 'modern-language-association', 'mhra-notes'] as const) {
    it(style, () => {
      const bib = buildBibliography(sources, { ...defaultApparatus(), style });
      expect(bib).toHaveLength(2);
      expect(bib[0].html).toMatch(/Carson/);
      const html = buildDocumentHtml({ doc: mkDoc(style), project, mode: 'color', target: 'pdf' });
      expect(html).toContain('Voices');
      expect(html).toContain('Fragment index');
      expect(html).toContain('Bibliography');
      expect(html).toContain('class="fn"');
      expect((html.match(/id="f\d+"/g) ?? []).length).toBe(2);
      const cites = formatCitations([{ sourceId: 's1', locator: '14' }], sources, { ...defaultApparatus(), style });
      expect(cites[0]).toMatch(/Carson/);
    });
  }
  it('B&W drops colour and keeps symbols', () => {
    const html = buildDocumentHtml({ doc: mkDoc('mhra-notes'), project, mode: 'bw', target: 'pdf' });
    expect(html).not.toContain(sources[0].voice.color);
    expect(html).toContain(sources[0].voice.symbol);
  });
  it('writes sample html for manual PDF check', () => {
    mkdirSync(process.env.OUT_DIR ?? '.', { recursive: true });
    if (process.env.OUT_DIR) writeFileSync(`${process.env.OUT_DIR}/sample.html`, buildDocumentHtml({ doc: mkDoc('chicago-notes-bibliography'), project, mode: 'color', target: 'pdf' }));
  });
});

describe('docx export', () => {
  it('produces a Word file with native footnotes and the apparatus', async () => {
    const { buildDocx } = await import('../src/export/docx');
    const blob = await buildDocx(mkDoc('chicago-notes-bibliography'), project, 'color');
    const buf = new Uint8Array(await blob.arrayBuffer());
    expect(String.fromCharCode(...buf.slice(0, 2))).toBe('PK');
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(buf);
    expect(Object.keys(zip.files)).toContain('word/footnotes.xml');
    expect(await zip.file('word/footnotes.xml')!.async('string')).toContain('My own note.');
    const body = await zip.file('word/document.xml')!.async('string');
    expect(body).toContain('everything that exists');
    expect(body.toUpperCase()).toContain('C0392B');
    expect(body).toContain('Bibliography');
  });
});

import CSL from 'citeproc';
import type { ApparatusSettings, CitationStyleId, CslItem, Source } from '../model/types';

import chicagoNotes from './csl/chicago-notes-bibliography.csl?raw';
import chicagoAuthorDate from './csl/chicago-author-date.csl?raw';
import mla from './csl/modern-language-association.csl?raw';
import mhra from './csl/mhra-notes.csl?raw';
import localeUS from './csl/locales-en-US.xml?raw';
import localeGB from './csl/locales-en-GB.xml?raw';

const STYLES: Record<CitationStyleId, string> = {
  'chicago-notes-bibliography': chicagoNotes,
  'chicago-author-date': chicagoAuthorDate,
  'modern-language-association': mla,
  'mhra-notes': mhra,
};

const LOCALES: Record<string, string> = { 'en-US': localeUS, 'en-GB': localeGB };

export const STYLE_LABELS: Record<CitationStyleId, string> = {
  'chicago-notes-bibliography': 'Chicago (notes & bibliography)',
  'chicago-author-date': 'Chicago (author-date)',
  'modern-language-association': 'MLA',
  'mhra-notes': 'MHRA (notes)',
};

/** Styles that put citations in notes rather than in the running text. */
export const NOTE_STYLES: CitationStyleId[] = ['chicago-notes-bibliography', 'mhra-notes'];

export interface CitationRequest {
  sourceId: string;
  locator?: string;
  prefix?: string;
  suffix?: string;
}

export interface BibliographyEntry {
  sourceId: string;
  html: string;
}

function makeEngine(sources: Source[], settings: ApparatusSettings) {
  const items: Record<string, CslItem> = {};
  for (const s of sources) items[s.id] = { ...s.csl, id: s.id };

  const sys = {
    retrieveLocale: (lang: string) => LOCALES[lang] ?? LOCALES['en-US'],
    retrieveItem: (id: string) => items[id],
  };
  const engine = new CSL.Engine(sys, STYLES[settings.style], settings.locale, true);
  engine.updateItems(sources.map((s) => s.id));
  return engine;
}

/** Formatted bibliography for the sources actually used, sorted by the style's own rules. */
export function buildBibliography(
  sources: Source[],
  settings: ApparatusSettings,
): BibliographyEntry[] {
  if (!sources.length) return [];
  const engine = makeEngine(sources, settings);
  const result = engine.makeBibliography();
  if (!result) return [];
  const [params, entries] = result as [{ entry_ids: string[][] }, string[]];
  return entries.map((html, i) => ({ sourceId: params.entry_ids[i][0], html: html.trim() }));
}

/**
 * Format citations in document order. For note styles the returned strings are note
 * text (full form first time, short form after, ibid. where the style provides it);
 * for author-date styles they are parenthetical citations.
 */
export function formatCitations(
  requests: CitationRequest[],
  sources: Source[],
  settings: ApparatusSettings,
): string[] {
  if (!requests.length) return [];
  const engine = makeEngine(sources, settings);
  const noteStyle = NOTE_STYLES.includes(settings.style);
  const out: string[] = [];
  const pre: [string, number][] = [];

  requests.forEach((r, i) => {
    const citation = {
      citationID: `c${i}`,
      citationItems: [
        {
          id: r.sourceId,
          locator: r.locator || undefined,
          label: 'page',
          prefix: r.prefix || undefined,
          suffix: r.suffix || undefined,
        },
      ],
      properties: { noteIndex: noteStyle ? i + 1 : 0 },
    };
    const [, cluster] = engine.processCitationCluster(citation, [...pre], []) as [
      unknown,
      [number, string, string][],
    ];
    // citeproc may re-flow earlier citations (ibid.); the last entry is the new one
    const mine = cluster.find((c) => c[2] === citation.citationID);
    for (const c of cluster) {
      const idx = Number(String(c[2]).slice(1));
      if (!Number.isNaN(idx)) out[idx] = c[1];
    }
    if (mine) out[i] = mine[1];
    pre.push([citation.citationID, 0]);
  });
  return out;
}

/** Short author label for the key and fragment index, e.g. "Carson". */
export function shortAuthor(csl: Record<string, unknown>): string {
  const a = (csl.author ?? csl.editor) as { family?: string; literal?: string }[] | undefined;
  if (!a?.length) return String(csl.title ?? 'Untitled');
  const names = a.map((x) => x.family ?? x.literal ?? '');
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names[0]} et al.`;
}

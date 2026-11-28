import type { CslItem } from '../model/types';

export interface ZoteroStatus {
  running: boolean;
  api: boolean;
}

export interface ZoteroItem {
  key: string;
  version: number;
  data: {
    key: string;
    itemType: string;
    title?: string;
    creators?: { firstName?: string; lastName?: string; name?: string }[];
    date?: string;
    parentItem?: string;
    annotationType?: string;
    annotationText?: string;
    annotationComment?: string;
    annotationPageLabel?: string;
    annotationColor?: string;
  };
  meta?: { creatorSummary?: string; numChildren?: number };
}

const api = (path: string) => `/zotero/api/users/0${path}`;

export async function zoteroStatus(): Promise<ZoteroStatus> {
  try {
    return await (await fetch('/zotero/status')).json();
  } catch {
    return { running: false, api: false };
  }
}

export async function searchItems(q: string, limit = 25): Promise<ZoteroItem[]> {
  const params = new URLSearchParams({
    limit: String(limit),
    itemType: '-attachment',
    sort: 'dateModified',
    direction: 'desc',
  });
  if (q) {
    params.set('q', q);
    params.set('qmode', 'everything');
  }
  const r = await fetch(api(`/items/top?${params}`));
  if (!r.ok) throw new Error(`Zotero: ${r.status}`);
  return r.json();
}

const TYPE_MAP: Record<string, string> = {
  journalArticle: 'article-journal', book: 'book', bookSection: 'chapter', webpage: 'webpage',
  thesis: 'thesis', magazineArticle: 'article-magazine', newspaperArticle: 'article-newspaper',
  conferencePaper: 'paper-conference', report: 'report', interview: 'interview',
  letter: 'personal_communication', manuscript: 'manuscript', film: 'motion_picture',
  audioRecording: 'song', artwork: 'graphic', blogPost: 'post-weblog', encyclopediaArticle: 'entry-encyclopedia',
  dictionaryEntry: 'entry-dictionary', presentation: 'speech', podcast: 'broadcast', videoRecording: 'motion_picture',
};
const CREATOR_MAP: Record<string, string> = {
  author: 'author', editor: 'editor', translator: 'translator', seriesEditor: 'collection-editor',
  interviewer: 'interviewer', director: 'director', contributor: 'contributor', bookAuthor: 'container-author',
};

/**
 * Zotero's local API cannot produce CSL-JSON itself (it answers 500), so build it from the
 * plain item JSON. Covers the fields citation styles actually use.
 */
export function zoteroToCsl(item: ZoteroItem['data'] & Record<string, any>): CslItem {
  const d = item;
  const csl: Record<string, any> = { id: d.key, type: TYPE_MAP[d.itemType] ?? 'document' };
  csl.title = d.title || d.subject || d.caseName || '';
  for (const c of (d.creators ?? []) as { creatorType?: string; firstName?: string; lastName?: string; name?: string }[]) {
    const role = CREATOR_MAP[c.creatorType ?? 'author'] ?? 'contributor';
    (csl[role] ??= []).push(c.name ? { literal: c.name } : { family: c.lastName, given: c.firstName });
  }
  const container = d.publicationTitle || d.bookTitle || d.websiteTitle || d.proceedingsTitle || d.encyclopediaTitle || d.blogTitle;
  if (container) csl['container-title'] = container;
  const set = (k: string, v: unknown) => v && (csl[k] = v);
  set('publisher', d.publisher || d.university || d.institution || d.studio || d.label);
  set('publisher-place', d.place);
  set('volume', d.volume); set('issue', d.issue); set('page', d.pages);
  set('edition', d.edition); set('DOI', d.DOI); set('URL', d.url); set('ISBN', d.ISBN); set('ISSN', d.ISSN);
  set('genre', d.thesisType || d.reportType || d.genre); set('abstract', d.abstractNote);
  set('collection-title', d.series); set('number-of-volumes', d.numberOfVolumes);
  if (d.date) {
    const y = String(d.date).match(/\b(\d{4})\b/)?.[1];
    if (y) {
      const m = String(d.date).match(/\b(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/);
      csl.issued = { 'date-parts': [m ? [Number(m[1]), Number(m[2]), ...(m[3] ? [Number(m[3])] : [])] : [Number(y)]] };
    } else csl.issued = { literal: d.date };
  }
  if (d.accessDate) {
    const a = String(d.accessDate).match(/(\d{4})-(\d{2})-(\d{2})/);
    if (a) csl.accessed = { 'date-parts': [[Number(a[1]), Number(a[2]), Number(a[3])]] };
  }
  return csl as CslItem;
}

export async function getCsl(key: string): Promise<CslItem> {
  const r = await fetch(api(`/items/${key}`));
  if (!r.ok) throw new Error(`Zotero: ${r.status}`);
  const body = (await r.json()) as ZoteroItem;
  return zoteroToCsl(body.data);
}

/**
 * Fetch every annotation (highlight/note) on every attachment of an item.
 * Zotero hides annotations from a plain /children call, so ask for them explicitly.
 */
export async function getAnnotations(key: string): Promise<ZoteroItem[]> {
  const kids: ZoteroItem[] = await (await fetch(api(`/items/${key}/children`))).json();
  const out: ZoteroItem[] = [];
  for (const att of kids.filter((k) => k.data.itemType === 'attachment')) {
    for (let start = 0; ; start += 100) {
      const r = await fetch(api(`/items/${att.key}/children?itemType=annotation&limit=100&start=${start}`));
      if (!r.ok) break;
      const page: ZoteroItem[] = await r.json();
      out.push(...page);
      if (page.length < 100) break;
    }
  }
  return out;
}

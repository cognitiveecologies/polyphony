// Core data model for Polyphony.
// A "project" is a folder on disk holding a shared source/quote library
// and one or more documents (pieces or chapters) that weave from it.

export type MarkerChannel =
  | 'color'
  | 'highlight'
  | 'font'
  | 'symbol'
  | 'sigla'
  | 'margin'
  | 'underline';

export interface VoiceProfile {
  /** ink color, used by the 'color' channel */
  color: string;
  /** background highlight, used by the 'highlight' channel */
  highlightColor: string;
  /** font-family, used by the 'font' channel */
  fontFamily: string;
  /** italic | normal | small-caps, used by the 'font' channel */
  fontStyle: 'normal' | 'italic' | 'small-caps' | 'bold';
  /** a single glyph shown after each fragment, e.g. "♥" */
  symbol: string;
  /** short abbreviation shown as a superscript, e.g. "Carson" or "A" */
  siglum: string;
  /** short label for margin marks / sidenotes */
  marginLabel: string;
  /** underline style, used by the 'underline' channel (a B&W-safe option) */
  underline: 'none' | 'solid' | 'dotted' | 'dashed' | 'wavy' | 'double';
  /** lane index for chorus/score layout, assigned automatically but overridable */
  lane?: number;
}

/** CSL-JSON item, the format Zotero and citeproc-js both speak. */
export type CslItem = Record<string, unknown> & { id: string; type: string };

export interface Source {
  id: string;
  /** present if this source was imported from Zotero */
  zoteroKey?: string;
  /** Zotero library id the item lives in, needed to re-sync */
  zoteroLibraryId?: number;
  csl: CslItem;
  voice: VoiceProfile;
  createdAt: string;
  updatedAt: string;
}

export type QuoteOrigin = 'paste' | 'annotation' | 'bulk' | 'manual';

export interface Quote {
  id: string;
  sourceId: string;
  text: string;
  /** page, section, or other locator, as a display string e.g. "47" or "12-14" */
  locator?: string;
  locatorType: 'page' | 'paragraph' | 'section' | 'none';
  tags: string[];
  note?: string;
  origin: QuoteOrigin;
  /** for annotation imports, the Zotero annotation key, so re-import can dedupe */
  zoteroAnnotationKey?: string;
  createdAt: string;
}

/** Which marker channels are active for a document, and the B&W fallback mapping. */
export interface RenderRecipe {
  channels: MarkerChannel[];
  /** channels to use when exporting in black & white, replacing 'color'/'highlight' */
  bwChannels: MarkerChannel[];
  hoverReveal: boolean;
}

export type CitationStyleId =
  | 'chicago-notes-bibliography'
  | 'chicago-author-date'
  | 'modern-language-association'
  | 'mhra-notes';

export interface ApparatusSettings {
  style: CitationStyleId;
  locale: 'en-US' | 'en-GB';
  showVoiceKey: boolean;
  showFragmentIndex: boolean;
  showBibliography: boolean;
  notePosition: 'footnote' | 'endnote';
  fragmentPageRefStyle: 'index' | 'endnote' | 'inline';
}

export interface PolyphonyDocument {
  id: string;
  title: string;
  /** ProseMirror/TipTap JSON document */
  content: unknown;
  recipe: RenderRecipe;
  apparatus: ApparatusSettings;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  sources: Source[];
  quotes: Quote[];
  documentOrder: string[];
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_PALETTE: { color: string; symbol: string }[] = [
  { color: '#c0392b', symbol: '♥' },
  { color: '#1f6f8b', symbol: '★' },
  { color: '#6a4c93', symbol: '◆' },
  { color: '#2a7f62', symbol: '●' },
  { color: '#b5651d', symbol: '▲' },
  { color: '#8e44ad', symbol: '✦' },
  { color: '#16697a', symbol: '❖' },
  { color: '#4a4e69', symbol: '☾' },
  { color: '#a4243b', symbol: '✿' },
  { color: '#3d5a80', symbol: '■' },
  { color: '#606c38', symbol: '◇' },
  { color: '#9e2a2b', symbol: '✧' },
];

export const DEFAULT_FONTS = [
  'EB Garamond',
  'Source Serif 4',
  'IBM Plex Sans',
  'IBM Plex Mono',
  'Cormorant',
  'Libre Franklin',
];

export function defaultVoiceProfile(index: number): VoiceProfile {
  const p = DEFAULT_PALETTE[index % DEFAULT_PALETTE.length];
  const underlines: VoiceProfile['underline'][] = ['solid', 'dotted', 'dashed', 'wavy', 'double'];
  return {
    color: p.color,
    highlightColor: p.color + '33',
    fontFamily: DEFAULT_FONTS[index % DEFAULT_FONTS.length],
    fontStyle: 'normal',
    symbol: p.symbol,
    siglum: '',
    marginLabel: '',
    underline: underlines[index % underlines.length],
    lane: index,
  };
}

export function defaultRecipe(): RenderRecipe {
  return {
    channels: ['color', 'symbol'],
    bwChannels: ['underline', 'symbol'],
    hoverReveal: true,
  };
}

export function defaultApparatus(): ApparatusSettings {
  return {
    style: 'chicago-notes-bibliography',
    locale: 'en-US',
    showVoiceKey: true,
    showFragmentIndex: true,
    showBibliography: true,
    notePosition: 'footnote',
    fragmentPageRefStyle: 'index',
  };
}

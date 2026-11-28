import type { MarkerChannel, RenderRecipe, VoiceProfile } from '../model/types';

export type RenderMode = 'screen' | 'color' | 'bw';

export interface MarkerOutput {
  /** inline CSS for the fragment span */
  style: Record<string, string>;
  /** glyph appended after the fragment, or '' */
  symbol: string;
  /** superscript siglum appended after the fragment, or '' */
  siglum: string;
  /** margin label, or '' */
  margin: string;
}

/** Channels that rely on color and must be swapped out in B&W mode. */
const COLOR_CHANNELS: MarkerChannel[] = ['color', 'highlight'];

export function activeChannels(recipe: RenderRecipe, mode: RenderMode): MarkerChannel[] {
  if (mode === 'bw') return recipe.bwChannels.filter((c) => !COLOR_CHANNELS.includes(c));
  return recipe.channels;
}

/**
 * The single place that turns (voice, recipe, mode) into visual output.
 * The editor, HTML export and PDF export all call this so they stay identical.
 */
export function renderMarkers(
  voice: VoiceProfile,
  recipe: RenderRecipe,
  mode: RenderMode = 'screen',
): MarkerOutput {
  const channels = activeChannels(recipe, mode);
  const style: Record<string, string> = {};

  if (channels.includes('color')) style.color = voice.color;
  if (channels.includes('highlight')) style.backgroundColor = voice.highlightColor;

  if (channels.includes('font')) {
    style.fontFamily = `'${voice.fontFamily}', serif`;
    if (voice.fontStyle === 'italic') style.fontStyle = 'italic';
    if (voice.fontStyle === 'bold') style.fontWeight = '700';
    if (voice.fontStyle === 'small-caps') style.fontVariantCaps = 'small-caps';
  }

  if (channels.includes('underline') && voice.underline !== 'none') {
    style.textDecorationLine = 'underline';
    style.textDecorationStyle = voice.underline;
    style.textUnderlineOffset = '0.18em';
  }

  return {
    style,
    symbol: channels.includes('symbol') ? voice.symbol : '',
    siglum: channels.includes('sigla') ? voice.siglum : '',
    margin: channels.includes('margin') ? voice.marginLabel || voice.siglum || voice.symbol : '',
  };
}

export function styleToCss(style: Record<string, string>): string {
  return Object.entries(style)
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}:${v}`)
    .join(';');
}

/** Derive a default siglum from CSL author data, e.g. "Carson" -> "Ca". */
export function deriveSiglum(csl: Record<string, unknown>): string {
  const authors = csl.author as { family?: string; literal?: string }[] | undefined;
  const name = authors?.[0]?.family ?? authors?.[0]?.literal ?? (csl.title as string) ?? '?';
  return name.slice(0, 2).replace(/^./, (c) => c.toUpperCase());
}

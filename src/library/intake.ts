import { nanoid } from 'nanoid';
import type { Quote } from '../model/types';

export interface ParsedChunk {
  text: string;
  locator?: string;
}

// Matches a leading page marker like "p. 47", "pp. 12-14", "(47)", "[47]" or "47:".
const LEADING_LOCATOR = /^\s*(?:\(|\[)?(?:pp?\.?\s*)?(\d+(?:\s*[-–]\s*\d+)?)(?:\)|\]|:)?\s*[:\-–]?\s+(?=\S)/i;
// Matches a trailing page marker like "(p. 47)" or "(47)".
const TRAILING_LOCATOR = /\s*[(\[](?:pp?\.?\s*)?(\d+(?:\s*[-–]\s*\d+)?)[)\]]\s*$/i;

/** Split a block of pasted notes into quote chunks and detect page numbers. */
export function splitBulk(input: string, delimiter?: string): ParsedChunk[] {
  const raw = delimiter
    ? input.split(delimiter)
    : input.split(/\n\s*\n/);

  return raw
    .map((c) => c.trim())
    .filter(Boolean)
    .map((chunk) => {
      let text = chunk;
      let locator: string | undefined;

      const lead = text.match(LEADING_LOCATOR);
      if (lead && /^\s*(?:\(|\[|pp?\.)/i.test(text)) {
        locator = lead[1].replace(/\s+/g, '');
        text = text.slice(lead[0].length);
      } else {
        const trail = text.match(TRAILING_LOCATOR);
        if (trail) {
          locator = trail[1].replace(/\s+/g, '');
          text = text.slice(0, trail.index).trim();
        }
      }
      return { text: text.trim(), locator };
    });
}

export function makeQuote(
  sourceId: string,
  chunk: ParsedChunk,
  origin: Quote['origin'],
  extra: Partial<Quote> = {},
): Quote {
  return {
    id: nanoid(10),
    sourceId,
    text: chunk.text,
    locator: chunk.locator,
    locatorType: chunk.locator ? 'page' : 'none',
    tags: [],
    origin,
    createdAt: new Date().toISOString(),
    ...extra,
  };
}

/**
 * Compare a fragment in the draft with its original quote.
 * Allowed edits: trimming either end, ellipses ("..." or "…") for omissions,
 * and [bracketed] interpolations. Anything else is flagged as diverging.
 */
export function fragmentMatchesQuote(fragment: string, quote: string): boolean {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  // bracketed interpolations and ellipses both mark places where the quote is not reproduced
  const f = norm(fragment)
    .replace(/\[[^\]]*\]/g, '…')
    .split(/\s*(?:\.\.\.|…)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const q = norm(quote);
  let cursor = 0;
  for (const piece of f) {
    // strip stray punctuation at the trimmed edges so "cat," matches "cat"
    const cleaned = piece.replace(/^[\s.,;:!?'"“”‘’-]+|[\s.,;:!?'"“”‘’-]+$/g, '');
    if (!cleaned) continue;
    const idx = q.toLowerCase().indexOf(cleaned.toLowerCase(), cursor);
    if (idx === -1) return false;
    cursor = idx + cleaned.length;
  }
  return true;
}

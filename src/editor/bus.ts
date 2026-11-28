import type { Editor } from '@tiptap/core';
import type { Quote } from '../model/types';

// The active TipTap editor, reachable from the library sidebar and dialogs.
let current: Editor | null = null;
export const setEditor = (e: Editor | null) => {
  current = e;
};
export const getEditor = () => current;

export const QUOTE_MIME = 'application/x-polyphony-quote';

/** Insert a quote (or a trimmed part of it) at the cursor, attributed to its source. */
export function insertQuote(q: Quote, text: string = q.text) {
  const ed = current;
  if (!ed || !text) return;
  ed.chain()
    .focus()
    .insertContent([
      {
        type: 'text',
        text,
        marks: [{ type: 'voice', attrs: { sourceId: q.sourceId, quoteId: q.id, locator: q.locator ?? null } }],
      },
      { type: 'text', text: ' ' },
    ])
    .run();
}

import { Mark, Node, Extension, mergeAttributes } from '@tiptap/core';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { Mapping, ReplaceStep } from '@tiptap/pm/transform';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { Quote, RenderRecipe, Source } from '../model/types';
import { renderMarkers, styleToCss } from '../render/markers';
import { fragmentMatchesQuote } from '../library/intake';

/** Live data the decoration plugin reads. Held in a mutable ref so the editor needn't be rebuilt. */
export interface VoiceContext {
  sources: Source[];
  quotes: Quote[];
  recipe: RenderRecipe;
  /** voice currently "painting" new text, or null for the author's own voice */
  activeSourceId: string | null;
}

/**
 * Shared, mutable context the React layer writes into on every render. It lives at module
 * level (not in extension options) because TipTap deep-copies options, which would detach it.
 */
export const voiceCtx: { current: VoiceContext } = {
  current: { sources: [], quotes: [], recipe: null as never, activeSourceId: null },
};

export const voiceKey = new PluginKey('voice');

/** Text typed inside a chorus lane is attributed to that lane's voice automatically. */
function laneSource($pos: import('@tiptap/pm/model').ResolvedPos): string | null {
  for (let d = $pos.depth; d > 0; d--) {
    const n = $pos.node(d);
    if (n.type.name === 'chorusLane') return (n.attrs.sourceId as string) ?? null;
  }
  return null;
}
export const REFRESH = 'voice-refresh';

// ---------- voice mark ----------
export const VoiceMark = Mark.create({
  name: 'voice',
  inclusive: false,
  excludes: 'voice',

  addAttributes() {
    return {
      sourceId: { default: null },
      quoteId: { default: null },
      locator: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-voice]' }];
  },

  renderHTML({ HTMLAttributes, mark }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-voice': mark.attrs.sourceId,
        'data-quote': mark.attrs.quoteId,
        'data-locator': mark.attrs.locator,
      }),
      0,
    ];
  },
});

// ---------- voice decorations, paint mode ----------
export const VoiceBehaviour = Extension.create({
  name: 'voiceBehaviour',

  addProseMirrorPlugins() {
    const ctx = voiceCtx;

    const build = (doc: PMNode) => {
      const decos: Decoration[] = [];
      const { sources, quotes, recipe } = ctx.current;
      if (!recipe) return DecorationSet.empty;
      const srcById = new Map(sources.map((s) => [s.id, s]));
      const quoteById = new Map(quotes.map((q) => [q.id, q]));

      doc.descendants((node, pos) => {
        if (!node.isTextblock) return true;

        // group adjacent voice-marked text into fragments
        type Run = { from: number; to: number; attrs: Record<string, string | null>; text: string };
        const runs: Run[] = [];
        node.forEach((child, offset) => {
          const m = child.marks.find((mk) => mk.type.name === 'voice');
          const from = pos + 1 + offset;
          const to = from + child.nodeSize;
          const prev = runs[runs.length - 1];
          if (
            m &&
            prev &&
            prev.to === from &&
            prev.attrs.sourceId === m.attrs.sourceId &&
            prev.attrs.quoteId === m.attrs.quoteId &&
            prev.attrs.locator === m.attrs.locator
          ) {
            prev.to = to;
            prev.text += child.text ?? '';
          } else if (m) {
            runs.push({ from, to, attrs: m.attrs, text: child.text ?? '' });
          }
        });

        for (const run of runs) {
          const src = srcById.get(run.attrs.sourceId as string);
          if (!src) continue;
          const out = renderMarkers(src.voice, recipe, 'screen');
          const q = run.attrs.quoteId ? quoteById.get(run.attrs.quoteId as string) : undefined;
          const diverges = q ? !fragmentMatchesQuote(run.text, q.text) : false;
          const author =
            ((src.csl.author as { family?: string }[] | undefined)?.[0]?.family as string) ??
            (src.csl.title as string) ??
            'source';
          const tip = `${author}${run.attrs.locator ? ', ' + run.attrs.locator : ''}${diverges ? ' — differs from stored quote' : ''}`;

          decos.push(
            Decoration.inline(run.from, run.to, {
              class: `pp-frag${diverges ? ' pp-diverges' : ''}${recipe.hoverReveal ? ' pp-hover' : ''}`,
              style: styleToCss(out.style),
              'data-tip': tip,
            }),
          );

          if (out.symbol || out.siglum || out.margin) {
            decos.push(
              Decoration.widget(
                run.to,
                () => {
                  const w = document.createElement('span');
                  w.className = 'pp-marker';
                  w.contentEditable = 'false';
                  w.style.color = src.voice.color;
                  if (out.symbol) w.append(document.createTextNode(out.symbol));
                  if (out.siglum) {
                    const s = document.createElement('sup');
                    s.className = 'pp-siglum';
                    s.textContent = out.siglum;
                    w.append(s);
                  }
                  if (out.margin) {
                    const m = document.createElement('span');
                    m.className = 'pp-margin';
                    m.textContent = out.margin;
                    w.append(m);
                  }
                  return w;
                },
                { side: 1, key: `m-${run.from}-${out.symbol}-${out.siglum}-${out.margin}` },
              ),
            );
          }
        }
        return false;
      });
      return DecorationSet.create(doc, decos);
    };

    return [
      new Plugin({
        key: voiceKey,
        // Paint mode: any text inserted while a voice is active (or inside a chorus lane)
        // is attributed to it. Working from transactions, not key events, means typing,
        // dictation, IME and programmatic inserts are all covered.
        appendTransaction(trs, _old, state) {
          const type = state.schema.marks.voice;
          let out: Transaction | null = null;
          trs.forEach((t, ti) => {
            if (!t.docChanged || t.getMeta('history$') || t.getMeta(REFRESH)) return;
            t.steps.forEach((step, si) => {
              if (!(step instanceof ReplaceStep)) return;
              const { from, slice } = step as unknown as { from: number; slice: { size: number } };
              if (!slice.size) return;
              const rest = new Mapping();
              t.mapping.maps.slice(si + 1).forEach((m) => rest.appendMap(m));
              trs.slice(ti + 1).forEach((later) => later.mapping.maps.forEach((m) => rest.appendMap(m)));
              const start = rest.map(from, -1);
              const end = rest.map(from + slice.size, 1);
              const id = ctx.current.activeSourceId ?? laneSource(state.doc.resolve(Math.min(start, state.doc.content.size)));
              if (!id) return;
              state.doc.nodesBetween(start, end, (node, pos) => {
                if (node.isText && !node.marks.some((m) => m.type === type)) {
                  out = out ?? state.tr;
                  out.addMark(Math.max(pos, start), Math.min(pos + node.nodeSize, end), type.create({ sourceId: id }));
                }
              });
            });
          });
          return out;
        },
        state: {
          init: (_c, { doc }) => build(doc),
          apply: (tr, old) => (tr.docChanged || tr.getMeta(REFRESH) ? build(tr.doc) : old),
        },
        props: {
          decorations(state) {
            return voiceKey.getState(state);
          },

          // Pasted plain text is painted too.
          handlePaste(view, event) {
            const id = ctx.current.activeSourceId;
            const text = event.clipboardData?.getData('text/plain');
            if (!id || !text) return false;
            const { from, to } = view.state.selection;
            const type = view.state.schema.marks.voice;
            const tr = view.state.tr.insertText(text, from, to);
            tr.addMark(from, from + text.length, type.create({ sourceId: id }));
            view.dispatch(tr);
            return true;
          },

          // Clicking a footnote opens it for editing (handled in the React layer).
          handleClickOn(_v, _pos, node, nodePos) {
            if (node.type.name === 'note') {
              window.dispatchEvent(
                new CustomEvent('pp-edit-note', { detail: { attrs: node.attrs, pos: nodePos } }),
              );
              return true;
            }
            return false;
          },
        },
      }),
    ];
  },
});

// ---------- author's own notes ----------
export const NoteNode = Node.create({
  name: 'note',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      id: { default: null },
      kind: { default: 'footnote' }, // 'footnote' | 'endnote'
      text: { default: '' },
    };
  },
  parseHTML() {
    return [{ tag: 'sup[data-note]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      'sup',
      mergeAttributes(HTMLAttributes, {
        'data-note': node.attrs.id,
        'data-kind': node.attrs.kind,
        'data-text': node.attrs.text,
        class: 'pp-note',
      }),
      '✎',
    ];
  },
});

// ---------- conventional citation ----------
export const CitationNode = Node.create({
  name: 'citation',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      sourceId: { default: null },
      locator: { default: '' },
      prefix: { default: '' },
      suffix: { default: '' },
      label: { default: '' },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-citation]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-citation': node.attrs.sourceId,
        'data-locator': node.attrs.locator,
        class: 'pp-citation',
      }),
      node.attrs.label || '[cite]',
    ];
  },
});

// ---------- chorus (score) blocks ----------
export const ChorusNode = Node.create({
  name: 'chorus',
  group: 'block',
  content: 'chorusLane+',
  defining: true,
  parseHTML() {
    return [{ tag: 'div[data-chorus]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-chorus': '', class: 'pp-chorus' }), 0];
  },
});

export const ChorusLaneNode = Node.create({
  name: 'chorusLane',
  content: 'paragraph+',
  defining: true,
  addAttributes() {
    return { sourceId: { default: null } };
  },
  parseHTML() {
    return [{ tag: 'div[data-lane]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-lane': node.attrs.sourceId ?? '', class: 'pp-lane' }),
      0,
    ];
  },
});

// ---------- collecting fragments (used by the apparatus and exports) ----------
export interface Fragment {
  index: number;
  sourceId: string;
  quoteId: string | null;
  locator: string | null;
  text: string;
  /** 1-based paragraph (top-level block) number */
  paragraph: number;
}

export function collectFragments(doc: unknown): Fragment[] {
  const out: Fragment[] = [];
  let paragraph = 0;
  type J = { type?: string; text?: string; marks?: { type: string; attrs: Record<string, string> }[]; content?: J[] };

  const walkBlock = (block: J) => {
    let prev: Fragment | null = null;
    const visitInline = (n: J) => {
      if (n.type === 'text') {
        const m = n.marks?.find((mk) => mk.type === 'voice');
        if (m) {
          const a = m.attrs;
          if (prev && prev.sourceId === a.sourceId && prev.quoteId === (a.quoteId ?? null) && prev.locator === (a.locator ?? null)) {
            prev.text += n.text ?? '';
          } else {
            prev = {
              index: out.length + 1,
              sourceId: a.sourceId,
              quoteId: a.quoteId ?? null,
              locator: a.locator ?? null,
              text: n.text ?? '',
              paragraph,
            };
            out.push(prev);
          }
        } else prev = null;
      } else {
        // notes, citations, hard breaks: a fragment cannot continue across them
        prev = null;
        n.content?.forEach(visitInline);
      }
    };
    const isTextblock = block.content?.some((c) => c.type === 'text' || c.type === 'note' || c.type === 'citation' || c.type === 'hardBreak');
    if (isTextblock || !block.content) {
      paragraph++;
      prev = null;
      block.content?.forEach(visitInline);
    } else block.content.forEach(walkBlock);
  };

  (doc as J).content?.forEach(walkBlock);
  return out;
}

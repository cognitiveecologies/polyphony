import { useMemo, useState } from 'react';
import { useStore } from '../store/store';
import { useUI } from '../store/ui';
import { insertQuote, QUOTE_MIME } from '../editor/bus';
import { collectFragments } from '../editor/extensions';
import { shortAuthor } from '../apparatus/engine';
import type { Quote } from '../model/types';

export function Sidebar() {
  const { project, documents, activeDocId, setActiveDoc, addDocument } = useStore();
  const openDialog = useUI((s) => s.openDialog);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const activeDoc = documents.find((d) => d.id === activeDocId);

  // how often each quote is woven into the current document
  const usage = useMemo(() => {
    const m = new Map<string, number>();
    if (activeDoc) for (const f of collectFragments(activeDoc.content)) if (f.quoteId) m.set(f.quoteId, (m.get(f.quoteId) ?? 0) + 1);
    return m;
  }, [activeDoc?.content]);

  if (!project) return null;
  const q = filter.trim().toLowerCase();

  return (
    <aside className="sidebar">
      <section>
        <div className="side-head">
          <h3>Documents</h3>
          <button className="mini" onClick={() => addDocument()}>+</button>
        </div>
        {documents.map((d) => (
          <div key={d.id} className={d.id === activeDocId ? 'doc-row on' : 'doc-row'} onClick={() => setActiveDoc(d.id)}>
            {d.title || 'Untitled'}
          </div>
        ))}
      </section>

      <section className="library">
        <div className="side-head">
          <h3>Sources & quotes</h3>
        </div>
        <div className="side-actions">
          <button className="mini wide" onClick={() => openDialog({ kind: 'zotero' })}>Add from Zotero</button>
          <button className="mini wide" onClick={() => openDialog({ kind: 'source' })}>Add manually</button>
        </div>
        <input className="search" placeholder="Search quotes…" value={filter} onChange={(e) => setFilter(e.target.value)} />

        {project.sources.length === 0 && (
          <p className="hint">Add a source first (from Zotero or by hand), then paste in quotes and attach them to it.</p>
        )}

        {project.sources.map((s, i) => {
          const quotes = project.quotes.filter(
            (x) => x.sourceId === s.id && (!q || x.text.toLowerCase().includes(q) || (x.note ?? '').toLowerCase().includes(q)),
          );
          if (q && quotes.length === 0) return null;
          const isOpen = open[s.id] ?? true;
          return (
            <div key={s.id} className="source">
              <div className="source-head" onClick={() => setOpen({ ...open, [s.id]: !isOpen })}>
                <span className="glyph" style={{ color: s.voice.color }}>{s.voice.symbol}</span>
                <span className="source-name">
                  <b>{shortAuthor(s.csl)}</b>
                  <em>{String(s.csl.title ?? '')}</em>
                </span>
                <span className="count">{i < 9 ? i + 1 : ''}</span>
              </div>
              {isOpen && (
                <div className="source-body">
                  <div className="side-actions">
                    <button className="mini" onClick={() => openDialog({ kind: 'paste', sourceId: s.id })}>+ Quote</button>
                    <button className="mini" onClick={() => openDialog({ kind: 'bulk', sourceId: s.id })}>+ Bulk</button>
                    <button className="mini" onClick={() => openDialog({ kind: 'voice', sourceId: s.id })}>Style</button>
                  </div>
                  {quotes.map((qt) => (
                    <QuoteCard key={qt.id} quote={qt} used={usage.get(qt.id) ?? 0} color={s.voice.color} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </aside>
  );
}

function QuoteCard({ quote, used, color }: { quote: Quote; used: number; color: string }) {
  const removeQuote = useStore((s) => s.removeQuote);

  // Dragging a text selection inside the card inserts just that part.
  const selectedPart = (el: HTMLElement) => {
    const sel = window.getSelection();
    const t = sel?.toString().trim();
    if (t && sel?.anchorNode && el.contains(sel.anchorNode)) return t;
    return quote.text;
  };

  return (
    <div
      className="quote"
      style={{ borderLeftColor: color }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(QUOTE_MIME, JSON.stringify({ quoteId: quote.id, text: selectedPart(e.currentTarget) }));
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onDoubleClick={(e) => insertQuote(quote, selectedPart(e.currentTarget))}
      title="Drag into the text, or double-click to insert at the cursor. Select part of the quote first to insert only that part."
    >
      <div className="quote-text">{quote.text}</div>
      <div className="quote-meta">
        {quote.locator ? <span>p. {quote.locator}</span> : <span className="muted">no page</span>}
        {used > 0 && <span className="used">used {used}×</span>}
        <button className="link" onClick={() => insertQuote(quote)}>insert</button>
        <button className="link danger" onClick={() => confirm('Delete this quote?') && removeQuote(quote.id)}>×</button>
      </div>
      {quote.note && <div className="quote-note">{quote.note}</div>}
    </div>
  );
}

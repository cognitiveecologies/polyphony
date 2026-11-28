import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from '../store/store';
import { useUI } from '../store/ui';
import { getEditor } from '../editor/bus';
import { makeQuote, splitBulk } from '../library/intake';
import { shortAuthor, formatCitations } from '../apparatus/engine';
import { getAnnotations, getCsl, searchItems, zoteroStatus, type ZoteroItem, type ZoteroStatus } from '../zotero/client';
import { DEFAULT_FONTS, DEFAULT_PALETTE, type CslItem, type VoiceProfile } from '../model/types';
import { ExportDialog } from './ExportDialog';

function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={onClose}>
      <div className={wide ? 'modal wide' : 'modal'} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="link" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function SourceSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const sources = useStore((s) => s.project!.sources);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose a source…</option>
      {sources.map((s) => (
        <option key={s.id} value={s.id}>
          {s.voice.symbol} {shortAuthor(s.csl)} — {String(s.csl.title ?? '')}
        </option>
      ))}
    </select>
  );
}

export function Dialogs() {
  const dialog = useUI((s) => s.dialog);
  const close = useUI((s) => s.closeDialog);
  if (!dialog) return null;
  switch (dialog.kind) {
    case 'paste':
      return <PasteDialog sourceId={dialog.sourceId} onClose={close} />;
    case 'bulk':
      return <BulkDialog sourceId={dialog.sourceId} onClose={close} />;
    case 'source':
      return <SourceDialog onClose={close} />;
    case 'zotero':
      return <ZoteroDialog onClose={close} />;
    case 'voice':
      return <VoiceDialog sourceId={dialog.sourceId} onClose={close} />;
    case 'note':
      return <NoteDialog pos={dialog.pos} text={dialog.text} onClose={close} />;
    case 'cite':
      return <CiteDialog onClose={close} />;
    case 'chorus':
      return <ChorusDialog onClose={close} />;
    case 'export':
      return <ExportDialog onClose={close} />;
  }
}

// ---------- quotes ----------
function PasteDialog({ sourceId, onClose }: { sourceId?: string; onClose: () => void }) {
  const addQuotes = useStore((s) => s.addQuotes);
  const [sid, setSid] = useState(sourceId ?? '');
  const [text, setText] = useState('');
  const [page, setPage] = useState('');
  const [note, setNote] = useState('');
  const save = () => {
    addQuotes([makeQuote(sid, { text: text.trim(), locator: page.trim() || undefined }, 'paste', { note: note.trim() || undefined })]);
    onClose();
  };
  return (
    <Modal title="Add a quote" onClose={onClose}>
      <label>Source<SourceSelect value={sid} onChange={setSid} /></label>
      <label>Quote<textarea autoFocus rows={6} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <div className="row">
        <label>Page / locator<input value={page} onChange={(e) => setPage(e.target.value)} placeholder="47 or 12–14" /></label>
        <label>Private note<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <div className="modal-foot"><button className="primary" disabled={!sid || !text.trim()} onClick={save}>Save quote</button></div>
    </Modal>
  );
}

function BulkDialog({ sourceId, onClose }: { sourceId?: string; onClose: () => void }) {
  const addQuotes = useStore((s) => s.addQuotes);
  const [sid, setSid] = useState(sourceId ?? '');
  const [text, setText] = useState('');
  const [delim, setDelim] = useState('');
  const chunks = splitBulk(text, delim || undefined);
  return (
    <Modal title="Bulk add quotes" onClose={onClose} wide>
      <p className="hint">
        Paste many quotes at once. They are split on blank lines (or on the separator below). A page number at the start,
        like <code>p. 47</code> or <code>(47)</code>, or at the end, like <code>(p. 47)</code>, is picked up automatically.
      </p>
      <label>Source<SourceSelect value={sid} onChange={setSid} /></label>
      <label>Separator (optional)<input value={delim} onChange={(e) => setDelim(e.target.value)} placeholder="blank line by default; e.g. --- or ;;" /></label>
      <label>Quotes<textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} /></label>
      {chunks.length > 0 && (
        <div className="preview">
          <b>{chunks.length} quote{chunks.length === 1 ? '' : 's'} found</b>
          {chunks.slice(0, 4).map((c, i) => (
            <div key={i} className="preview-row"><span className="muted">{c.locator ? `p. ${c.locator}` : 'no page'}</span> {c.text.slice(0, 110)}{c.text.length > 110 ? '…' : ''}</div>
          ))}
        </div>
      )}
      <div className="modal-foot">
        <button className="primary" disabled={!sid || !chunks.length} onClick={() => { addQuotes(chunks.map((c) => makeQuote(sid, c, 'bulk'))); onClose(); }}>
          Add {chunks.length || ''} quotes
        </button>
      </div>
    </Modal>
  );
}

// ---------- sources ----------
const TYPES: [string, string][] = [
  ['book', 'Book'],
  ['chapter', 'Book chapter'],
  ['article-journal', 'Journal article'],
  ['webpage', 'Web page'],
  ['interview', 'Interview'],
  ['personal_communication', 'Personal communication'],
  ['manuscript', 'Manuscript / archive'],
  ['song', 'Song / recording'],
  ['motion_picture', 'Film'],
];

function SourceDialog({ onClose }: { onClose: () => void }) {
  const addSource = useStore((s) => s.addSource);
  const [f, setF] = useState({ type: 'book', family: '', given: '', title: '', container: '', publisher: '', place: '', year: '', url: '', page: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = () => {
    const csl: Record<string, unknown> = {
      id: 'manual',
      type: f.type,
      title: f.title,
      ...(f.family || f.given ? { author: [{ family: f.family, given: f.given }] } : {}),
      ...(f.container ? { 'container-title': f.container } : {}),
      ...(f.publisher ? { publisher: f.publisher } : {}),
      ...(f.place ? { 'publisher-place': f.place } : {}),
      ...(f.year ? { issued: { 'date-parts': [[Number(f.year)]] } } : {}),
      ...(f.url ? { URL: f.url } : {}),
      ...(f.page ? { page: f.page } : {}),
    };
    addSource(csl as CslItem);
    onClose();
  };
  return (
    <Modal title="Add a source by hand" onClose={onClose}>
      <label>Type<select value={f.type} onChange={set('type')}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <div className="row">
        <label>Author family name<input autoFocus value={f.family} onChange={set('family')} /></label>
        <label>Given name<input value={f.given} onChange={set('given')} /></label>
      </div>
      <label>Title<input value={f.title} onChange={set('title')} /></label>
      <label>Container (journal, book, site)<input value={f.container} onChange={set('container')} /></label>
      <div className="row">
        <label>Publisher<input value={f.publisher} onChange={set('publisher')} /></label>
        <label>Place<input value={f.place} onChange={set('place')} /></label>
        <label>Year<input value={f.year} onChange={set('year')} /></label>
      </div>
      <div className="row">
        <label>URL<input value={f.url} onChange={set('url')} /></label>
        <label>Pages<input value={f.page} onChange={set('page')} /></label>
      </div>
      <div className="modal-foot"><button className="primary" disabled={!f.title.trim()} onClick={save}>Add source</button></div>
    </Modal>
  );
}

function ZoteroDialog({ onClose }: { onClose: () => void }) {
  const { project, addSource, addQuotes } = useStore();
  const [status, setStatus] = useState<ZoteroStatus | null>(null);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<ZoteroItem[]>([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [withNotes, setWithNotes] = useState(true);
  const [msg, setMsg] = useState('');

  useEffect(() => { zoteroStatus().then(setStatus); }, []);
  useEffect(() => {
    if (!status?.api) return;
    const t = setTimeout(() => searchItems(q).then((r) => { setItems(r); setErr(''); }).catch((e) => setErr(String(e))), 250);
    return () => clearTimeout(t);
  }, [q, status]);

  const add = async (it: ZoteroItem) => {
    setBusy(it.key);
    setMsg('');
    try {
      const existing = project!.sources.find((s) => s.zoteroKey === it.key);
      const src = existing ?? addSource(await getCsl(it.key), { zoteroKey: it.key });
      if (withNotes) {
        const anns = await getAnnotations(it.key);
        const have = new Set(project!.quotes.map((x) => x.zoteroAnnotationKey));
        const fresh = anns
          .filter((a) => a.data.annotationText && !have.has(a.key))
          .map((a) =>
            makeQuote(src.id, { text: a.data.annotationText!, locator: a.data.annotationPageLabel }, 'annotation', {
              zoteroAnnotationKey: a.key,
              note: a.data.annotationComment || undefined,
            }),
          );
        if (fresh.length) addQuotes(fresh);
        setMsg(`Added “${it.data.title}” with ${fresh.length} highlight${fresh.length === 1 ? '' : 's'} from Zotero.`);
      } else setMsg(`Added “${it.data.title}”.`);
    } catch (e) {
      setErr(String(e));
    }
    setBusy('');
  };

  return (
    <Modal title="Add from Zotero" onClose={onClose} wide>
      {status === null && <p className="hint">Checking Zotero…</p>}
      {status && !status.running && <p className="warn">Zotero doesn’t seem to be running. Open the Zotero app, then reopen this window.</p>}
      {status?.running && !status.api && (
        <div className="warn">
          <b>One-time setup:</b> in Zotero, open <b>Settings → Advanced</b> and tick <b>“Allow other applications on this computer to communicate with Zotero”</b>. Then reopen this window.
        </div>
      )}
      {status?.api && (
        <>
          <input className="search" autoFocus placeholder="Search your Zotero library…" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="check"><input type="checkbox" checked={withNotes} onChange={(e) => setWithNotes(e.target.checked)} /> Also import my highlights from the PDF as quotes (with page numbers)</label>
          {err && <p className="warn">{err}</p>}
          {msg && <p className="ok">{msg}</p>}
          <div className="zlist">
            {items.map((it) => {
              const have = project!.sources.some((s) => s.zoteroKey === it.key);
              return (
                <div key={it.key} className="zrow">
                  <div><b>{it.meta?.creatorSummary ?? '—'}</b> <span className="muted">{it.data.date}</span><div>{it.data.title}</div></div>
                  <button className="mini" disabled={busy === it.key} onClick={() => add(it)}>{busy === it.key ? '…' : have ? 'Re-import highlights' : 'Add'}</button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Modal>
  );
}

// ---------- voice styling ----------
function VoiceDialog({ sourceId, onClose }: { sourceId: string; onClose: () => void }) {
  const source = useStore((s) => s.project!.sources.find((x) => x.id === sourceId));
  const updateVoice = useStore((s) => s.updateVoice);
  const removeSource = useStore((s) => s.removeSource);
  if (!source) return null;
  const v = source.voice;
  const set = (patch: Partial<VoiceProfile>) => updateVoice(sourceId, patch);
  return (
    <Modal title={`Style — ${shortAuthor(source.csl)}`} onClose={onClose}>
      <div className="row">
        <label>Ink color<input type="color" value={v.color} onChange={(e) => set({ color: e.target.value, highlightColor: e.target.value + '33' })} /></label>
        <label>Symbol<input value={v.symbol} onChange={(e) => set({ symbol: e.target.value })} /></label>
        <label>Siglum<input value={v.siglum} onChange={(e) => set({ siglum: e.target.value })} /></label>
      </div>
      <div className="swatches">
        {DEFAULT_PALETTE.map((p) => (
          <button key={p.symbol} className="swatch" style={{ color: p.color }} onClick={() => set({ color: p.color, highlightColor: p.color + '33', symbol: p.symbol })}>{p.symbol}</button>
        ))}
      </div>
      <div className="row">
        <label>Typeface<select value={v.fontFamily} onChange={(e) => set({ fontFamily: e.target.value })}>{DEFAULT_FONTS.map((f) => <option key={f}>{f}</option>)}</select></label>
        <label>Style<select value={v.fontStyle} onChange={(e) => set({ fontStyle: e.target.value as VoiceProfile['fontStyle'] })}>
          <option value="normal">Roman</option><option value="italic">Italic</option><option value="bold">Bold</option><option value="small-caps">Small caps</option>
        </select></label>
        <label>Underline<select value={v.underline} onChange={(e) => set({ underline: e.target.value as VoiceProfile['underline'] })}>
          {['none', 'solid', 'dotted', 'dashed', 'wavy', 'double'].map((u) => <option key={u}>{u}</option>)}
        </select></label>
      </div>
      <label>Margin label<input value={v.marginLabel} onChange={(e) => set({ marginLabel: e.target.value })} placeholder="e.g. Carson" /></label>
      <div className="modal-foot spread">
        <button className="link danger" onClick={() => { if (confirm('Remove this source and all its quotes? Text already woven in stays but loses its attribution styling.')) { removeSource(sourceId); onClose(); } }}>Remove source</button>
        <button className="primary" onClick={onClose}>Done</button>
      </div>
    </Modal>
  );
}

// ---------- notes, citations, chorus ----------
function NoteDialog({ pos, text: initial, onClose }: { pos?: number; text?: string; onClose: () => void }) {
  const [text, setText] = useState(initial ?? '');
  const ed = getEditor();
  const save = () => {
    if (!ed) return;
    if (pos !== undefined) {
      ed.view.dispatch(ed.state.tr.setNodeMarkup(pos, undefined, { ...ed.state.doc.nodeAt(pos)!.attrs, text }));
    } else {
      ed.chain().focus().insertContent({ type: 'note', attrs: { id: Math.random().toString(36).slice(2, 8), text } }).run();
    }
    onClose();
  };
  const remove = () => {
    if (ed && pos !== undefined) ed.chain().focus().deleteRange({ from: pos, to: pos + 1 }).run();
    onClose();
  };
  return (
    <Modal title={pos !== undefined ? 'Edit note' : 'Add a note'} onClose={onClose}>
      <label>Note text<textarea autoFocus rows={5} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <p className="hint">Notes are numbered automatically and appear as footnotes or endnotes depending on the document’s setting.</p>
      <div className="modal-foot spread">
        {pos !== undefined ? <button className="link danger" onClick={remove}>Delete note</button> : <span />}
        <button className="primary" disabled={!text.trim()} onClick={save}>Save</button>
      </div>
    </Modal>
  );
}

function CiteDialog({ onClose }: { onClose: () => void }) {
  const project = useStore((s) => s.project)!;
  const doc = useStore((s) => s.documents.find((d) => d.id === s.activeDocId))!;
  const [sid, setSid] = useState('');
  const [loc, setLoc] = useState('');
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  const save = () => {
    const src = project.sources.find((s) => s.id === sid)!;
    // a short preview label for the editor; real formatting happens at export time
    const label = formatCitations([{ sourceId: sid, locator: loc, prefix, suffix }], [src], doc.apparatus)[0]?.replace(/<[^>]+>/g, '') || shortAuthor(src.csl);
    getEditor()?.chain().focus().insertContent({ type: 'citation', attrs: { sourceId: sid, locator: loc, prefix, suffix, label: `[${label}]` } }).run();
    onClose();
  };
  return (
    <Modal title="Cite a source in your own prose" onClose={onClose}>
      <p className="hint">For when you cite conventionally, outside the woven fragments. Formatted in the document’s citation style.</p>
      <label>Source<SourceSelect value={sid} onChange={setSid} /></label>
      <div className="row">
        <label>Page<input value={loc} onChange={(e) => setLoc(e.target.value)} /></label>
        <label>Before<input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="see" /></label>
        <label>After<input value={suffix} onChange={(e) => setSuffix(e.target.value)} /></label>
      </div>
      <div className="modal-foot"><button className="primary" disabled={!sid} onClick={save}>Insert citation</button></div>
    </Modal>
  );
}

function ChorusDialog({ onClose }: { onClose: () => void }) {
  const sources = useStore((s) => s.project!.sources);
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const save = () => {
    const ed = getEditor();
    if (!ed) return;
    const lane = (id: string) => ({
      type: 'chorusLane',
      attrs: { sourceId: id },
      content: [{ type: 'paragraph', content: [] }],
    });
    ed.chain().focus().insertContent({ type: 'chorus', content: picked.map(lane) }).run();
    onClose();
  };
  return (
    <Modal title="Set a passage as a chorus" onClose={onClose}>
      <p className="hint">A chorus lays voices side by side in columns, like a musical score. Choose two or more voices. Each column is a lane you can write or drop quotes into.</p>
      {sources.map((s) => (
        <label key={s.id} className="check"><input type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} /> <span style={{ color: s.voice.color }}>{s.voice.symbol}</span> {shortAuthor(s.csl)}</label>
      ))}
      <div className="modal-foot"><button className="primary" disabled={picked.length < 2} onClick={save}>Insert chorus</button></div>
    </Modal>
  );
}

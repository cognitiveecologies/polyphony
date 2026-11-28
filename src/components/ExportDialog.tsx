import { useState } from 'react';
import { useStore } from '../store/store';
import { buildDocumentHtml } from '../export/html';
import { buildDocx } from '../export/docx';
import { embedFonts } from '../export/fonts';

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useStore((s) => s.project)!;
  const doc = useStore((s) => s.documents.find((d) => d.id === s.activeDocId))!;
  const [mode, setMode] = useState<'color' | 'bw'>('color');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const base = (doc.title || 'Untitled').replace(/[^\w\- ]+/g, '').trim() || 'Untitled';
  const suffix = mode === 'bw' ? ' (b&w)' : '';

  const run = async (kind: 'pdf' | 'html' | 'docx') => {
    setBusy(kind);
    setErr('');
    try {
      if (kind === 'pdf') {
        const html = buildDocumentHtml({ doc, project, mode, target: 'pdf' });
        const r = await fetch('/api/export/pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ html }),
        });
        if (!r.ok) throw new Error((await r.json()).error ?? 'PDF export failed');
        download(await r.blob(), `${base}${suffix}.pdf`);
      } else if (kind === 'html') {
        const html = await embedFonts(buildDocumentHtml({ doc, project, mode, target: 'html' }));
        download(new Blob([html], { type: 'text/html' }), `${base}${suffix}.html`);
      } else {
        download(await buildDocx(doc, project, mode), `${base}${suffix}.docx`);
      }
    } catch (e) {
      setErr(String(e instanceof Error ? e.message : e));
    }
    setBusy('');
  };

  return (
    <div className="modal-back" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head"><h2>Export “{doc.title || 'Untitled'}”</h2><button className="link" onClick={onClose}>✕</button></div>
        <div className="seg">
          <button className={mode === 'color' ? 'on' : ''} onClick={() => setMode('color')}>Color</button>
          <button className={mode === 'bw' ? 'on' : ''} onClick={() => setMode('bw')}>Black &amp; white</button>
        </div>
        <p className="hint">
          {mode === 'bw'
            ? `Black & white swaps color for the document’s B&W markers (${doc.recipe.bwChannels.join(', ') || 'none set'}).`
            : `Uses the markers you’ve switched on (${doc.recipe.channels.join(', ') || 'none'}).`}
        </p>
        <div className="export-buttons">
          <button className="primary" disabled={!!busy} onClick={() => run('pdf')}>{busy === 'pdf' ? 'Typesetting…' : 'PDF'}</button>
          <button disabled={!!busy} onClick={() => run('docx')}>{busy === 'docx' ? '…' : 'Word (.docx)'}</button>
          <button disabled={!!busy} onClick={() => run('html')}>{busy === 'html' ? '…' : 'Web page (.html)'}</button>
        </div>
        {err && <p className="warn">{err}</p>}
      </div>
    </div>
  );
}

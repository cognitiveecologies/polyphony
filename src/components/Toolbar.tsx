import type { Editor } from '@tiptap/core';
import { useEffect, useState } from 'react';
import { useStore } from '../store/store';
import { useUI } from '../store/ui';

export function Toolbar({
  editor,
  assign,
}: {
  editor: Editor | null;
  assign: (id: string | null) => void;
}) {
  const sources = useStore((s) => s.project!.sources);
  const activeSourceId = useStore((s) => s.activeSourceId);
  const openDialog = useUI((s) => s.openDialog);
  const [, force] = useState(0);

  // re-render on selection changes so active states stay correct
  useEffect(() => {
    if (!editor) return;
    const h = () => force((n) => n + 1);
    editor.on('selectionUpdate', h);
    editor.on('transaction', h);
    return () => {
      editor.off('selectionUpdate', h);
      editor.off('transaction', h);
    };
  }, [editor]);

  if (!editor) return null;
  const btn = (label: string, active: boolean, run: () => void, title?: string) => (
    <button className={active ? 'tb on' : 'tb'} title={title} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      {label}
    </button>
  );
  const active = sources.find((s) => s.id === activeSourceId);
  const hasSelection = !editor.state.selection.empty;

  return (
    <div className="toolbar">
      <div className="tb-group">
        {btn('B', editor.isActive('bold'), () => editor.chain().focus().toggleBold().run(), 'Bold')}
        {btn('I', editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run(), 'Italic')}
        {btn('H', editor.isActive('heading', { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run(), 'Heading')}
        {btn('❝', editor.isActive('blockquote'), () => editor.chain().focus().toggleBlockquote().run(), 'Block quote')}
      </div>

      <div className="tb-group voicebar">
        <span className="tb-label">{hasSelection ? 'Assign selection to' : 'Paint with'}</span>
        <button
          className={!activeSourceId && !hasSelection ? 'voice-chip on' : 'voice-chip'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => assign(null)}
          title="Your own voice (Ctrl+0)"
        >
          me
        </button>
        {sources.map((s, i) => (
          <button
            key={s.id}
            className={activeSourceId === s.id ? 'voice-chip on' : 'voice-chip'}
            style={{ borderColor: s.voice.color, color: s.voice.color }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => assign(s.id)}
            title={`${(s.csl.title as string) ?? ''}${i < 9 ? ` (Ctrl+${i + 1})` : ''}`}
          >
            {s.voice.symbol} {i < 9 ? i + 1 : ''}
          </button>
        ))}
        {active && !hasSelection && (
          <span className="painting" style={{ color: active.voice.color }}>
            painting {active.voice.symbol} · Esc to stop
          </span>
        )}
      </div>

      <div className="tb-group">
        <button className="tb" onMouseDown={(e) => e.preventDefault()} onClick={() => openDialog({ kind: 'note' })}>
          + Note
        </button>
        <button className="tb" onMouseDown={(e) => e.preventDefault()} onClick={() => openDialog({ kind: 'cite' })}>
          + Cite
        </button>
        <button className="tb" onMouseDown={(e) => e.preventDefault()} onClick={() => openDialog({ kind: 'chorus' })}>
          + Chorus
        </button>
      </div>
    </div>
  );
}

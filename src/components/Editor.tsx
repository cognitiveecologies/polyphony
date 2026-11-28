import { useEffect, useRef } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import {
  VoiceMark,
  VoiceBehaviour,
  NoteNode,
  CitationNode,
  ChorusNode,
  ChorusLaneNode,
  REFRESH,
  voiceCtx,
} from '../editor/extensions';
import { QUOTE_MIME, getEditor, setEditor } from '../editor/bus';
import { useStore } from '../store/store';
import type { PolyphonyDocument } from '../model/types';
import { Toolbar } from './Toolbar';

export function Editor({ doc }: { doc: PolyphonyDocument }) {
  const project = useStore((s) => s.project)!;
  const activeSourceId = useStore((s) => s.activeSourceId);
  const setActiveSource = useStore((s) => s.setActiveSource);
  const updateDocContent = useStore((s) => s.updateDocContent);

  voiceCtx.current = { sources: project.sources, quotes: project.quotes, recipe: doc.recipe, activeSourceId };

  // Read the latest sources inside key handlers without rebuilding the editor.
  const sourcesRef = useRef(project.sources);
  sourcesRef.current = project.sources;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Placeholder.configure({
        placeholder: 'Write in your own voice, or pick a voice and start weaving…',
      }),
      VoiceMark,
      VoiceBehaviour,
      NoteNode,
      CitationNode,
      ChorusNode,
      ChorusLaneNode,
    ],
    content: doc.content as object,
    onUpdate: ({ editor }) => updateDocContent(doc.id, editor.getJSON()),
    editorProps: {
      attributes: { class: 'pp-prose', spellcheck: 'true' },

      handleKeyDown(_view, e) {
        // Ctrl+1..9 assign / paint the nth source; Ctrl+0 returns to your own voice.
        if (e.ctrlKey && !e.metaKey && !e.altKey && /^[0-9]$/.test(e.key)) {
          e.preventDefault();
          const n = Number(e.key);
          assign(n === 0 ? null : (sourcesRef.current[n - 1]?.id ?? undefined));
          return true;
        }
        if (e.key === 'Escape' && useStore.getState().activeSourceId) {
          setActiveSource(null);
          return true;
        }
        return false;
      },

      handleDrop(view, event) {
        const raw = event.dataTransfer?.getData(QUOTE_MIME);
        if (!raw) return false;
        event.preventDefault();
        const { quoteId, text } = JSON.parse(raw) as { quoteId: string; text: string };
        const q = useStore.getState().project?.quotes.find((x) => x.id === quoteId);
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        if (!q || pos === undefined) return true;
        const type = view.state.schema.marks.voice;
        const mark = type.create({ sourceId: q.sourceId, quoteId: q.id, locator: q.locator ?? null });
        const tr = view.state.tr
          .insert(pos, view.state.schema.text(' '))
          .insert(pos, view.state.schema.text(text, [mark]));
        view.dispatch(tr);
        return true;
      },
    },
  });

  function assign(id: string | null | undefined) {
    // key handlers are created once, so look the editor up rather than closing over it
    const ed = getEditor();
    if (id === undefined || !ed) return;
    const { empty } = ed.state.selection;
    if (empty) {
      setActiveSource(id);
    } else if (id) {
      ed.chain().focus().setMark('voice', { sourceId: id }).run();
    } else {
      ed.chain().focus().unsetMark('voice').run();
    }
  }

  useEffect(() => {
    setEditor(editor);
    return () => setEditor(null);
  }, [editor]);

  // Re-decorate when voices, quotes or the recipe change.
  useEffect(() => {
    if (!editor) return;
    editor.view.dispatch(editor.state.tr.setMeta(REFRESH, true));
  }, [editor, project.sources, project.quotes, doc.recipe]);

  return (
    <div className="editor-wrap">
      <Toolbar editor={editor} assign={assign} />
      <div className="page">
        <input
          className="doc-title"
          value={doc.title}
          onChange={(e) => useStore.getState().updateDocMeta(doc.id, { title: e.target.value })}
          placeholder="Title"
        />
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

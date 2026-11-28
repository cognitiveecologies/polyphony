import { useStore } from '../store/store';
import { useUI } from '../store/ui';
import { STYLE_LABELS } from '../apparatus/engine';
import type { CitationStyleId, MarkerChannel } from '../model/types';

const CHANNELS: { id: MarkerChannel; label: string; hint: string }[] = [
  { id: 'color', label: 'Text color', hint: 'Ink color per voice' },
  { id: 'highlight', label: 'Highlight', hint: 'Colored background' },
  { id: 'font', label: 'Typeface', hint: 'Font and style per voice' },
  { id: 'underline', label: 'Underline', hint: 'Solid, dotted, wavy… (works in B&W)' },
  { id: 'symbol', label: 'Symbol', hint: 'A glyph after each fragment' },
  { id: 'sigla', label: 'Siglum', hint: 'Tiny letters after each fragment' },
  { id: 'margin', label: 'Margin label', hint: 'Source named in the margin' },
];

export function RightPanel() {
  const doc = useStore((s) => s.documents.find((d) => d.id === s.activeDocId));
  const { setRecipe, setApparatus } = useStore();
  const openDialog = useUI((s) => s.openDialog);
  if (!doc) return null;
  const { recipe, apparatus } = doc;

  const toggle = (key: 'channels' | 'bwChannels', id: MarkerChannel) => {
    const cur = recipe[key];
    setRecipe({ [key]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };

  return (
    <aside className="panel">
      <section>
        <h3>How voices show</h3>
        <p className="hint">Combine any of these. Each voice’s own color, font and symbol are set in the library (Style).</p>
        <table className="chan">
          <thead><tr><th></th><th>Screen / color</th><th>B&amp;W print</th></tr></thead>
          <tbody>
            {CHANNELS.map((c) => (
              <tr key={c.id} title={c.hint}>
                <td>{c.label}</td>
                <td><input type="checkbox" checked={recipe.channels.includes(c.id)} onChange={() => toggle('channels', c.id)} /></td>
                <td>
                  <input
                    type="checkbox"
                    disabled={c.id === 'color' || c.id === 'highlight'}
                    checked={recipe.bwChannels.includes(c.id)}
                    onChange={() => toggle('bwChannels', c.id)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <label className="check"><input type="checkbox" checked={recipe.hoverReveal} onChange={(e) => setRecipe({ hoverReveal: e.target.checked })} /> Hover to reveal source and page</label>
      </section>

      <section>
        <h3>Citations & apparatus</h3>
        <label>Citation style
          <select value={apparatus.style} onChange={(e) => setApparatus({ style: e.target.value as CitationStyleId, locale: e.target.value === 'mhra-notes' ? 'en-GB' : apparatus.locale })}>
            {Object.entries(STYLE_LABELS).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select>
        </label>
        <label>Language
          <select value={apparatus.locale} onChange={(e) => setApparatus({ locale: e.target.value as 'en-US' | 'en-GB' })}>
            <option value="en-US">English (US)</option><option value="en-GB">English (UK)</option>
          </select>
        </label>
        <label>Your notes appear as
          <select value={apparatus.notePosition} onChange={(e) => setApparatus({ notePosition: e.target.value as 'footnote' | 'endnote' })}>
            <option value="footnote">Footnotes</option><option value="endnote">Endnotes</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={apparatus.showVoiceKey} onChange={(e) => setApparatus({ showVoiceKey: e.target.checked })} /> Voice key</label>
        <label className="check"><input type="checkbox" checked={apparatus.showFragmentIndex} onChange={(e) => setApparatus({ showFragmentIndex: e.target.checked })} /> Fragment index (with page numbers)</label>
        <label className="check"><input type="checkbox" checked={apparatus.showBibliography} onChange={(e) => setApparatus({ showBibliography: e.target.checked })} /> Bibliography</label>
      </section>

      <button className="primary big" onClick={() => openDialog({ kind: 'export' })}>Export…</button>
    </aside>
  );
}

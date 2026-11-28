import { useEffect, useState } from 'react';
import { useStore } from './store/store';
import { useUI } from './store/ui';
import { Editor } from './components/Editor';
import { Sidebar } from './components/Sidebar';
import { RightPanel } from './components/RightPanel';
import { Dialogs } from './components/Dialogs';

function Start() {
  const { projects, loadProjectList, openProject, createProject } = useStore();
  const [name, setName] = useState('');
  useEffect(() => {
    loadProjectList().then(() => {
      const last = localStorage.getItem('pp-last-project');
      if (last) openProject(last).catch(() => {});
    });
  }, [loadProjectList, openProject]);
  return (
    <div className="start">
      <h1>Polyphony</h1>
      <p className="tagline">A word processor for texts woven from many voices.</p>
      {projects.length > 0 && (
        <div className="start-list">
          <h3>Your projects</h3>
          {projects.map((p) => (
            <button key={p.id} className="start-row" onClick={() => openProject(p.id)}>{p.name}</button>
          ))}
        </div>
      )}
      <form
        className="start-new"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) createProject(name.trim());
        }}
      >
        <input autoFocus placeholder="Name a new project…" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="primary" disabled={!name.trim()}>Create</button>
      </form>
    </div>
  );
}

export default function App() {
  const project = useStore((s) => s.project);
  const doc = useStore((s) => s.documents.find((d) => d.id === s.activeDocId));
  const saving = useStore((s) => s.saving);
  const openDialog = useUI((s) => s.openDialog);

  useEffect(() => {
    const h = (e: Event) => {
      const { attrs, pos } = (e as CustomEvent).detail;
      openDialog({ kind: 'note', pos, text: attrs.text });
    };
    window.addEventListener('pp-edit-note', h);
    return () => window.removeEventListener('pp-edit-note', h);
  }, [openDialog]);

  if (!project) return <Start />;
  return (
    <div className="app">
      <header className="topbar">
        <b className="brand">Polyphony</b>
        <span className="proj">{project.name}</span>
        <span className="save">{saving === 'pending' ? 'Saving…' : saving === 'saved' ? 'Saved' : ''}</span>
        <button className="link" onClick={() => { localStorage.removeItem('pp-last-project'); useStore.setState({ project: null, documents: [], activeDocId: null }); }}>Switch project</button>
      </header>
      <div className="workspace">
        <Sidebar />
        <main>{doc && <Editor key={doc.id} doc={doc} />}</main>
        <RightPanel />
      </div>
      <Dialogs />
    </div>
  );
}

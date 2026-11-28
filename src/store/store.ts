import { create } from 'zustand';
import { nanoid } from 'nanoid';
import type {
  PolyphonyDocument,
  Project,
  Quote,
  Source,
  RenderRecipe,
  ApparatusSettings,
} from '../model/types';
import { defaultApparatus, defaultRecipe, defaultVoiceProfile } from '../model/types';
import { deriveSiglum } from '../render/markers';

const now = () => new Date().toISOString();
const emptyDoc = { type: 'doc', content: [{ type: 'paragraph' }] };

async function put(url: string, body: unknown) {
  await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

interface State {
  project: Project | null;
  documents: PolyphonyDocument[];
  activeDocId: string | null;
  /** voice painting new text; null = the author's own voice */
  activeSourceId: string | null;
  saving: 'idle' | 'pending' | 'saved';

  projects: { id: string; name: string }[];
  loadProjectList: () => Promise<void>;
  openProject: (id: string) => Promise<void>;
  createProject: (name: string) => Promise<void>;

  setActiveDoc: (id: string) => void;
  addDocument: (title?: string) => void;
  updateDocContent: (id: string, content: unknown) => void;
  updateDocMeta: (id: string, patch: Partial<Pick<PolyphonyDocument, 'title' | 'recipe' | 'apparatus'>>) => void;
  setRecipe: (patch: Partial<RenderRecipe>) => void;
  setApparatus: (patch: Partial<ApparatusSettings>) => void;
  setActiveSource: (id: string | null) => void;

  addSource: (csl: Source['csl'], extra?: Partial<Source>) => Source;
  updateSource: (id: string, patch: Partial<Source>) => void;
  updateVoice: (id: string, patch: Partial<Source['voice']>) => void;
  removeSource: (id: string) => void;
  addQuotes: (quotes: Quote[]) => void;
  updateQuote: (id: string, patch: Partial<Quote>) => void;
  removeQuote: (id: string) => void;
}

const timers: Record<string, ReturnType<typeof setTimeout>> = {};
function debounced(key: string, fn: () => void, ms = 600) {
  clearTimeout(timers[key]);
  timers[key] = setTimeout(fn, ms);
}

export const useStore = create<State>((set, get) => {
  const saveProject = () =>
    debounced('project', async () => {
      const p = get().project;
      if (!p) return;
      set({ saving: 'pending' });
      await put(`/api/projects/${p.id}`, { ...p, updatedAt: now() });
      set({ saving: 'saved' });
    });

  const saveDoc = (id: string) =>
    debounced('doc-' + id, async () => {
      const p = get().project;
      const d = get().documents.find((x) => x.id === id);
      if (!p || !d) return;
      set({ saving: 'pending' });
      await put(`/api/projects/${p.id}/documents/${id}`, d);
      set({ saving: 'saved' });
    });

  const mutateProject = (fn: (p: Project) => Project) => {
    const p = get().project;
    if (!p) return;
    set({ project: fn(p) });
    saveProject();
  };

  const mutateDoc = (id: string, fn: (d: PolyphonyDocument) => PolyphonyDocument) => {
    set({ documents: get().documents.map((d) => (d.id === id ? { ...fn(d), updatedAt: now() } : d)) });
    saveDoc(id);
  };

  return {
    project: null,
    documents: [],
    activeDocId: null,
    activeSourceId: null,
    saving: 'idle',
    projects: [],

    loadProjectList: async () => {
      const r = await fetch('/api/projects');
      set({ projects: await r.json() });
    },

    openProject: async (id) => {
      const r = await fetch(`/api/projects/${id}`);
      const { project, documents } = await r.json();
      set({ project, documents, activeDocId: documents[0]?.id ?? null, activeSourceId: null });
      localStorage.setItem('pp-last-project', id);
    },

    createProject: async (name) => {
      const id = nanoid(8);
      const docId = nanoid(8);
      const project: Project = {
        id,
        name,
        sources: [],
        quotes: [],
        documentOrder: [docId],
        createdAt: now(),
        updatedAt: now(),
      };
      const doc: PolyphonyDocument = {
        id: docId,
        title: 'Untitled',
        content: emptyDoc,
        recipe: defaultRecipe(),
        apparatus: defaultApparatus(),
        order: 0,
        createdAt: now(),
        updatedAt: now(),
      };
      await put(`/api/projects/${id}`, project);
      await put(`/api/projects/${id}/documents/${docId}`, doc);
      set({ project, documents: [doc], activeDocId: docId, activeSourceId: null });
      localStorage.setItem('pp-last-project', id);
    },

    setActiveDoc: (id) => set({ activeDocId: id }),

    addDocument: (title = 'Untitled') => {
      const id = nanoid(8);
      const doc: PolyphonyDocument = {
        id,
        title,
        content: emptyDoc,
        recipe: get().documents[0]?.recipe ?? defaultRecipe(),
        apparatus: get().documents[0]?.apparatus ?? defaultApparatus(),
        order: get().documents.length,
        createdAt: now(),
        updatedAt: now(),
      };
      set({ documents: [...get().documents, doc], activeDocId: id });
      mutateProject((p) => ({ ...p, documentOrder: [...p.documentOrder, id] }));
      saveDoc(id);
    },

    updateDocContent: (id, content) => mutateDoc(id, (d) => ({ ...d, content })),
    updateDocMeta: (id, patch) => mutateDoc(id, (d) => ({ ...d, ...patch })),
    setRecipe: (patch) => {
      const id = get().activeDocId;
      if (id) mutateDoc(id, (d) => ({ ...d, recipe: { ...d.recipe, ...patch } }));
    },
    setApparatus: (patch) => {
      const id = get().activeDocId;
      if (id) mutateDoc(id, (d) => ({ ...d, apparatus: { ...d.apparatus, ...patch } }));
    },
    setActiveSource: (id) => set({ activeSourceId: id }),

    addSource: (csl, extra = {}) => {
      const p = get().project!;
      const idx = p.sources.length;
      const voice = defaultVoiceProfile(idx);
      voice.siglum = deriveSiglum(csl);
      const source: Source = {
        id: nanoid(8),
        csl,
        voice,
        createdAt: now(),
        updatedAt: now(),
        ...extra,
      };
      mutateProject((p) => ({ ...p, sources: [...p.sources, source] }));
      return source;
    },

    updateSource: (id, patch) =>
      mutateProject((p) => ({
        ...p,
        sources: p.sources.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: now() } : s)),
      })),

    updateVoice: (id, patch) =>
      mutateProject((p) => ({
        ...p,
        sources: p.sources.map((s) => (s.id === id ? { ...s, voice: { ...s.voice, ...patch } } : s)),
      })),

    removeSource: (id) => {
      mutateProject((p) => ({
        ...p,
        sources: p.sources.filter((s) => s.id !== id),
        quotes: p.quotes.filter((q) => q.sourceId !== id),
      }));
      if (get().activeSourceId === id) set({ activeSourceId: null });
    },

    addQuotes: (quotes) => mutateProject((p) => ({ ...p, quotes: [...p.quotes, ...quotes] })),
    updateQuote: (id, patch) =>
      mutateProject((p) => ({ ...p, quotes: p.quotes.map((q) => (q.id === id ? { ...q, ...patch } : q)) })),
    removeQuote: (id) => mutateProject((p) => ({ ...p, quotes: p.quotes.filter((q) => q.id !== id) })),
  };
});

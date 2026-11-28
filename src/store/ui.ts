import { create } from 'zustand';

export type Dialog =
  | { kind: 'paste'; sourceId?: string }
  | { kind: 'bulk'; sourceId?: string }
  | { kind: 'source' }
  | { kind: 'zotero' }
  | { kind: 'voice'; sourceId: string }
  | { kind: 'note'; pos?: number; text?: string }
  | { kind: 'cite' }
  | { kind: 'chorus' }
  | { kind: 'export' }
  | null;

interface UI {
  dialog: Dialog;
  openDialog: (d: Dialog) => void;
  closeDialog: () => void;
  panel: 'voices' | 'document';
  setPanel: (p: 'voices' | 'document') => void;
}

export const useUI = create<UI>((set) => ({
  dialog: null,
  openDialog: (dialog) => set({ dialog }),
  closeDialog: () => set({ dialog: null }),
  panel: 'voices',
  setPanel: (panel) => set({ panel }),
}));

import { create } from 'zustand';
import type { CadDocument } from '../model/types';
import { createEmptyDocument } from '../model/factory';
import { applyOperations, type CadOperation } from '../model/operations';

const HISTORY_LIMIT = 200;

interface DocumentState {
  doc: CadDocument;
  past: { doc: CadDocument; label: string }[];
  future: { doc: CadDocument; label: string }[];
  /** 最後にファイル保存してから変更があるか */
  dirty: boolean;
  /** 操作列を適用（1回の「元に戻す」で取り消される単位） */
  dispatch: (ops: CadOperation[], label: string) => void;
  undo: () => string | null;
  redo: () => string | null;
  /** 新規作成・ファイル読込時（履歴をリセット） */
  load: (doc: CadDocument) => void;
  markSaved: () => void;
}

export const useDocumentStore = create<DocumentState>((set, get) => ({
  doc: createEmptyDocument(),
  past: [],
  future: [],
  dirty: false,
  dispatch: (ops, label) => {
    if (ops.length === 0) return;
    const { doc, past } = get();
    const next = applyOperations(doc, ops);
    next.meta = { ...next.meta, updatedAt: new Date().toISOString() };
    set({ doc: next, past: [...past, { doc, label }].slice(-HISTORY_LIMIT), future: [], dirty: true });
  },
  undo: () => {
    const { past, doc, future } = get();
    const last = past[past.length - 1];
    if (!last) return null;
    set({ doc: last.doc, past: past.slice(0, -1), future: [{ doc, label: last.label }, ...future], dirty: true });
    return last.label;
  },
  redo: () => {
    const { past, doc, future } = get();
    const next = future[0];
    if (!next) return null;
    set({ doc: next.doc, past: [...past, { doc, label: next.label }], future: future.slice(1), dirty: true });
    return next.label;
  },
  load: (doc) => set({ doc, past: [], future: [], dirty: false }),
  markSaved: () => set({ dirty: false }),
}));

import type { CadDocument } from '../model/types';
import { parseDocument, serializeDocument } from './jsonFormat';

/** ブラウザ内（localStorage）への自動保存。ファイル保存の代わりではなく、作業中の復旧用 */
const KEY = 'sekono-cad:autosave';

export const saveAutosave = (doc: CadDocument): void => {
  try {
    localStorage.setItem(KEY, serializeDocument(doc));
  } catch {
    /* 容量超過等は無視（ファイル保存を優先） */
  }
};

export const loadAutosave = (): CadDocument | null => {
  try {
    const s = localStorage.getItem(KEY);
    return s ? parseDocument(s) : null;
  } catch {
    return null;
  }
};

export const clearAutosave = (): void => localStorage.removeItem(KEY);

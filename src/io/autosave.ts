import type { CadDocument } from '../model/types';
import { parseDocument, serializeDocument } from './jsonFormat';

/** ブラウザ内（localStorage）への自動保存。ファイル保存の代わりではなく、作業中の復旧用 */
const KEY = 'sekono-cad:autosave';

/** これより図形が多い図面はブラウザ内に自動保存しない（保存領域は約5MBのため） */
export const AUTOSAVE_MAX_ENTITIES = 20000;

/** 自動保存できたか。false のときは古い自動保存も消す（別の図面が復元されないように） */
export const saveAutosave = (doc: CadDocument): boolean => {
  try {
    if (doc.entities.length > AUTOSAVE_MAX_ENTITIES) throw new Error('too large');
    localStorage.setItem(KEY, serializeDocument(doc));
    return true;
  } catch {
    try { localStorage.removeItem(KEY); } catch { /* 何もしない */ }
    return false;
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

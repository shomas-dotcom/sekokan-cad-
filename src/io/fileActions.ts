import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { createEmptyDocument } from '../model/factory';
import { parseDocument, serializeDocument, FileFormatError } from './jsonFormat';
import { downloadText, pickTextFile } from './browserFile';

const log = (s: string) => useEditorStore.getState().appendLog(s);

const safeName = (title: string) => (title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'drawing');

/** ファイル操作（新規・開く・保存）。画面のボタンとコマンドの両方から呼ばれる */
export const fileActions = {
  save(): void {
    const { doc, markSaved } = useDocumentStore.getState();
    const name = `${safeName(doc.meta.title)}.sekono.json`;
    downloadText(name, serializeDocument(doc));
    markSaved();
    log(`保存しました: ${name}`);
  },
  async open(): Promise<void> {
    const f = await pickTextFile('.json,.sekono.json,application/json');
    if (!f) return;
    try {
      const doc = parseDocument(f.text);
      useDocumentStore.getState().load(doc);
      useEditorStore.getState().set({ selection: [] });
      log(`読み込みました: ${f.name}（図形 ${doc.entities.length} 個）`);
      const { zoomExtents } = await import('../commands/controller');
      zoomExtents();
    } catch (e) {
      log(`読込エラー: ${e instanceof FileFormatError ? e.message : String(e)}`);
    }
  },
  newDocument(): void {
    const { dirty } = useDocumentStore.getState();
    if (dirty && !window.confirm('保存していない変更があります。破棄して新規作成しますか？')) return;
    useDocumentStore.getState().load(createEmptyDocument());
    useEditorStore.getState().set({ selection: [] });
    log('新しい図面を作成しました');
  },
};

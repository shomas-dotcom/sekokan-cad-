import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { createEmptyDocument } from '../model/factory';
import { parseDocument, serializeDocument, FileFormatError } from './jsonFormat';
import { downloadText, pickBinaryFile, pickTextFile } from './browserFile';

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
  async importDxf(): Promise<void> {
    const f = await pickBinaryFile('.dxf');
    if (!f) return;
    const { dirty } = useDocumentStore.getState();
    if (dirty && !window.confirm('保存していない変更があります。破棄して DXF を開きますか？')) return;
    try {
      const { importDxf, decodeDxf } = await import('./dxfImport');
      const res = importDxf(decodeDxf(f.data), f.name.replace(/\.dxf$/i, ''));
      useDocumentStore.getState().load(res.doc);
      useDocumentStore.setState({ dirty: true });
      useEditorStore.getState().set({ selection: [] });
      const skipped = Object.entries(res.skipped).map(([k, v]) => `${k}×${v}`).join('、');
      log(`DXF を読み込みました: ${f.name}（図形 ${res.doc.entities.length} 個、レイヤー ${res.doc.layers.length}）${skipped ? ` 未対応で省略: ${skipped}` : ''}`);
      const { zoomExtents } = await import('../commands/controller');
      zoomExtents();
    } catch (e) {
      log(`DXF 読込エラー: ${e instanceof Error ? e.message : String(e)}`);
    }
  },
  async exportDxf(): Promise<void> {
    const { doc } = useDocumentStore.getState();
    const { exportDxf } = await import('./dxfExport');
    const name = `${safeName(doc.meta.title)}.dxf`;
    downloadText(name, exportDxf(doc), 'application/dxf');
    log(`DXF を書き出しました: ${name}（寸法・ハッチングは線と文字に分解）`);
  },
  newDocument(): void {
    const { dirty } = useDocumentStore.getState();
    if (dirty && !window.confirm('保存していない変更があります。破棄して新規作成しますか？')) return;
    useDocumentStore.getState().load(createEmptyDocument());
    useEditorStore.getState().set({ selection: [] });
    log('新しい図面を作成しました');
  },
};

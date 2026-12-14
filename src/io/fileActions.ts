import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { createEmptyDocument } from '../model/factory';
import { parseDocument, serializeDocument, FileFormatError } from './jsonFormat';
import { downloadBlob, downloadText, pickBinaryFile, pickTextFile } from './browserFile';
import type { CadImportResult } from './cadImport';

export { detectCadFormat } from './cadFormat';

/** 読込は Web Worker で行う（使えない環境ではその場で行う） */
const importInWorker = async (data: ArrayBuffer, title: string): Promise<CadImportResult> => {
  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('./importWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    const { importCadFile } = await import('./cadImport');
    return importCadFile(data, title);
  }
  try {
    return await new Promise<CadImportResult>((resolve, reject) => {
      worker!.onmessage = (ev: MessageEvent<{ ok: boolean; res?: CadImportResult; error?: string }>) =>
        (ev.data.ok ? resolve(ev.data.res!) : reject(new Error(ev.data.error)));
      worker!.onerror = (ev) => reject(new Error(ev.message || '読込処理でエラーが発生しました'));
      worker!.postMessage({ data, title }, [data]);
    });
  } finally {
    worker.terminate();
  }
};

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
  /** DXF・DWG・JWW を読み込む（形式はファイルの中身で判定） */
  async importCad(accept = '.dxf,.dwg,.jww'): Promise<void> {
    const f = await pickBinaryFile(accept);
    if (!f) return;
    const { dirty } = useDocumentStore.getState();
    if (dirty && !window.confirm('保存していない変更があります。破棄して図面を開きますか？')) return;
    const title = f.name.replace(/\.(dxf|dwg|jww)$/i, '');
    const t0 = performance.now();
    const big = f.data.byteLength > 2_000_000;
    if (big) log(`読込中: ${f.name}（${(f.data.byteLength / 1e6).toFixed(1)}MB。大きな図面は数十秒かかります）`);
    try {
      const res = await importInWorker(f.data, title);
      const label = res.label;
      useDocumentStore.getState().load(res.doc);
      useDocumentStore.setState({ dirty: true });
      useEditorStore.getState().set({ selection: [] });
      const skipped = Object.entries(res.skipped).map(([k, v]) => `${k}×${v}`).join('、');
      const sec = big ? `、${((performance.now() - t0) / 1000).toFixed(1)}秒` : '';
      log(`${label} を読み込みました: ${f.name}（図形 ${res.doc.entities.length.toLocaleString()} 個、レイヤー ${res.doc.layers.length}${sec}）${skipped ? ` 未対応で省略: ${skipped}` : ''}`);
      res.notes.forEach(log);
      const { zoomExtents } = await import('../commands/controller');
      zoomExtents();
    } catch (e) {
      log(`読込エラー: ${e instanceof Error ? e.message : String(e)}`);
    }
  },
  importDxf(): Promise<void> {
    return fileActions.importCad('.dxf');
  },
  async exportDxf(): Promise<void> {
    const { doc } = useDocumentStore.getState();
    const { exportDxf } = await import('./dxfExport');
    const name = `${safeName(doc.meta.title)}.dxf`;
    downloadText(name, exportDxf(doc), 'application/dxf');
    log(`DXF を書き出しました: ${name}（寸法・ハッチングは線と文字に分解）`);
  },
  async exportDwg(): Promise<void> {
    const { doc } = useDocumentStore.getState();
    try {
      const { exportDwg } = await import('./dwg');
      const name = `${safeName(doc.meta.title)}.dwg`;
      downloadBlob(name, new Blob([exportDwg(doc) as BlobPart], { type: 'application/acad' }));
      log(`DWG を書き出しました: ${name}（AutoCAD 2010 形式。寸法・ハッチングは線と文字に分解）`);
    } catch (e) {
      log(`DWG 書出しエラー: ${e instanceof Error ? e.message : String(e)}`);
    }
  },
  async exportJww(): Promise<void> {
    const { doc } = useDocumentStore.getState();
    try {
      const { exportJww } = await import('./jwwFile');
      const { PAPER_LABEL } = await import('./jww');
      const { bytes, report } = await exportJww(doc);
      const name = `${safeName(doc.meta.title)}.jww`;
      downloadBlob(name, new Blob([bytes as BlobPart], { type: 'application/octet-stream' }));
      const merged = report.mergedLayers ? `、レイヤーが256を超えたため ${report.mergedLayers} 個を最後のレイヤにまとめました` : '';
      log(`JWW を書き出しました: ${name}（Jw_cad 用、縮尺 1/${doc.settings.scale}、用紙 ${PAPER_LABEL[report.paperSize] ?? report.paperSize}。寸法・ハッチングは線・文字・ソリッドに分解${merged}）`);
    } catch (e) {
      log(`JWW 書出しエラー: ${e instanceof Error ? e.message : String(e)}`);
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

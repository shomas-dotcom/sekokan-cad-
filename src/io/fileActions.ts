import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { createEmptyDocument } from '../model/factory';
import { parseDocument, serializeDocument, FileFormatError } from './jsonFormat';
import { downloadBlob, downloadText, pickBinaryFile, pickTextFile } from './browserFile';
import type { CadDocument } from '../model/types';

/** ファイルの中身から図面形式を判定（拡張子は信用しない） */
export const detectCadFormat = (data: ArrayBuffer): 'jww' | 'dwg' | 'dxf' => {
  const head = String.fromCharCode(...new Uint8Array(data.slice(0, 8)));
  if (head === 'JwwData.') return 'jww';
  if (/^AC10\d\d/.test(head.slice(0, 6))) return 'dwg';
  return 'dxf';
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
    const kind = detectCadFormat(f.data);
    const title = f.name.replace(/\.(dxf|dwg|jww)$/i, '');
    try {
      let res: { doc: CadDocument; skipped: Record<string, number> };
      let label: string;
      if (kind === 'jww') {
        const { importJww } = await import('./jwwFile');
        res = await importJww(f.data, title);
        label = `JWW（Jw_cad、縮尺 1/${res.doc.settings.scale}）`;
      } else if (kind === 'dwg') {
        const { importDwg } = await import('./dwg');
        const r = importDwg(f.data, title);
        res = r;
        label = `DWG（${r.version}）`;
      } else {
        const { importDxf, decodeDxf } = await import('./dxfImport');
        res = importDxf(decodeDxf(f.data), title);
        label = 'DXF';
      }
      useDocumentStore.getState().load(res.doc);
      useDocumentStore.setState({ dirty: true });
      useEditorStore.getState().set({ selection: [] });
      const skipped = Object.entries(res.skipped).map(([k, v]) => `${k}×${v}`).join('、');
      log(`${label} を読み込みました: ${f.name}（図形 ${res.doc.entities.length} 個、レイヤー ${res.doc.layers.length}）${skipped ? ` 未対応で省略: ${skipped}` : ''}`);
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

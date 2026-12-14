import { useState } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { newId } from '../model/factory';
import type { Entity, Layer } from '../model/types';
import type { CadOperation } from '../model/operations';
import { pickBinaryFile } from '../io/browserFile';
import { COMMON_SCALES } from '../io/pdfExport';

type PdfMod = typeof import('../io/pdfImport');

/** PDF 取込：下図（画像）として敷く／線・文字を図形として取り込む */
export const PdfImportDialog = ({ onClose }: { onClose: () => void }) => {
  const { doc, dispatch } = useDocumentStore();
  const appendLog = useEditorStore((s) => s.appendLog);
  const [file, setFile] = useState<{ name: string; pdf: Awaited<ReturnType<PdfMod['openPdf']>>; mod: PdfMod } | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [scale, setScale] = useState(doc.settings.scale);
  const [asUnderlay, setAsUnderlay] = useState(true);
  const [asVectors, setAsVectors] = useState(true);
  const [withText, setWithText] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const choose = async () => {
    const f = await pickBinaryFile('.pdf,application/pdf');
    if (!f) return;
    try {
      const mod = await import('../io/pdfImport');
      const pdf = await mod.openPdf(f.data);
      setFile({ name: f.name, pdf, mod });
      setPageNo(1);
      setError('');
    } catch (e) {
      setError(`PDF を開けませんでした: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const run = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const ops: CadOperation[] = [];
      let n = 0;
      if (asUnderlay) {
        const img = await file.mod.pageToImage(file.pdf, pageNo);
        ops.push({ op: 'addUnderlay', underlay: { id: newId('ul'), name: `${file.name} p${pageNo}`, dataUrl: img.dataUrl, x: 0, y: 0, width: img.widthMm * scale, height: img.heightMm * scale, opacity: 0.5, visible: true } });
      }
      if (asVectors) {
        const drafts = await file.mod.pageToEntities(file.pdf, pageNo, scale, withText);
        let layer = doc.layers.find((l) => l.name === 'PDF取込');
        if (!layer) {
          layer = { id: newId('layer'), name: 'PDF取込', color: '#ce93d8', lineType: 'continuous', lineWeight: 0.18, visible: true } satisfies Layer;
          ops.push({ op: 'addLayer', layer });
        }
        const entities = drafts.map((d) => ({ ...d, id: newId(), layerId: layer!.id }) as Entity);
        n = entities.length;
        ops.push({ op: 'addEntities', entities });
      }
      dispatch(ops, 'PDF取込');
      appendLog(`PDF を取り込みました: ${file.name} ${pageNo}ページ（1:${scale}${asUnderlay ? '・下図' : ''}${asVectors ? `・図形 ${n} 個` : ''}）。縮尺がずれている場合は「下図」の縮尺合わせ、図形は SCALE の R（参照）で合わせられます`);
      const { zoomExtents } = await import('../commands/controller');
      zoomExtents();
      onClose();
    } catch (e) {
      setError(`取込に失敗しました: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal" role="dialog" aria-label="PDF取込">
        <h2>PDF取込（PDFから図面を作成）</h2>
        <div className="props">
          <div className="prop-row"><span>ファイル</span>
            <span>{file ? `${file.name}（${file.pdf.numPages}ページ）` : '未選択'} <button onClick={choose} data-testid="pdf-choose">PDFを選ぶ…</button></span>
          </div>
          {file && file.pdf.numPages > 1 && (
            <div className="prop-row"><span>ページ</span>
              <input className="field-input" type="number" min={1} max={file.pdf.numPages} value={pageNo} onChange={(e) => setPageNo(Math.min(file.pdf.numPages, Math.max(1, Number(e.target.value) || 1)))} />
            </div>
          )}
          <div className="prop-row"><span>PDF の縮尺 1:</span>
            <select value={scale} onChange={(e) => setScale(Number(e.target.value))} data-testid="pdfin-scale">
              {[...new Set([...COMMON_SCALES, scale])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <label className="prop-row"><span>下図（画像）として敷く</span><input type="checkbox" checked={asUnderlay} onChange={(e) => setAsUnderlay(e.target.checked)} /></label>
          <label className="prop-row"><span>線を図形として取り込む（CADで作られたPDF向け）</span><input type="checkbox" checked={asVectors} onChange={(e) => setAsVectors(e.target.checked)} data-testid="pdfin-vectors" /></label>
          {asVectors && <label className="prop-row"><span>文字も取り込む</span><input type="checkbox" checked={withText} onChange={(e) => setWithText(e.target.checked)} /></label>}
          <p className="muted small">スキャンした図面（画像だけのPDF）は線を取り出せないため、下図としてなぞって作図してください。</p>
        </div>
        {error && <p style={{ color: '#ef5350' }}>{error}</p>}
        <div className="modal-actions">
          <button onClick={onClose} disabled={busy}>キャンセル</button>
          <button className="btn-primary" onClick={run} disabled={!file || busy || (!asUnderlay && !asVectors)} data-testid="pdfin-run">{busy ? '取込中…' : '取り込む'}</button>
        </div>
      </div>
    </div>
  );
};

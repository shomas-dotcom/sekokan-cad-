import { useMemo, useState } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { screenToWorld } from '../geometry/viewport';
import { mergeBBox } from '../geometry/measure';
import { entityBBox } from '../model/entityGeometry';
import { COMMON_SCALES, PAPER_MM, canvasTextRenderer, exportPdf, fitsPaper, paperSizeMm, suggestScale, type PaperSize } from '../io/pdfExport';
import { downloadBlob } from '../io/browserFile';

/** PDF縮尺指定出力のダイアログ */
export const PdfExportDialog = ({ onClose }: { onClose: () => void }) => {
  const doc = useDocumentStore((s) => s.doc);
  const { viewport, canvasSize, appendLog } = useEditorStore();
  const [paper, setPaper] = useState<PaperSize>('A3');
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [scale, setScale] = useState(doc.settings.scale);
  const [rangeMode, setRangeMode] = useState<'extents' | 'view'>('extents');
  const [mono, setMono] = useState(true);
  const [title, setTitle] = useState(doc.meta.title);

  const range = useMemo(() => {
    if (rangeMode === 'view') {
      const a = screenToWorld(viewport, { x: 0, y: canvasSize.height });
      const b = screenToWorld(viewport, { x: canvasSize.width, y: 0 });
      return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y };
    }
    const visible = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id));
    return doc.entities.filter((e) => visible.has(e.layerId)).reduce((b, e) => mergeBBox(b, entityBBox(e)), null as ReturnType<typeof entityBBox>)
      ?? { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
  }, [rangeMode, doc, viewport, canvasSize]);

  const { w, h } = paperSizeMm(paper, orientation);
  const fits = fitsPaper(range, w, h, scale);
  const suggested = suggestScale(range, w, h);

  const run = () => {
    const pdf = exportPdf(doc, { paper, orientation, scale, range, monochrome: mono, title, renderText: canvasTextRenderer(mono) });
    const name = `${(title || 'drawing').replace(/[\\/:*?"<>|]/g, '_')}_S1-${scale}_${paper}.pdf`;
    downloadBlob(name, pdf.output('blob'));
    appendLog(`PDF を出力しました: ${name}（${paper}・1:${scale}）`);
    onClose();
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-label="PDF出力">
        <h2>PDF出力（縮尺指定）</h2>
        <div className="props">
          <div className="prop-row"><span>用紙</span>
            <select value={paper} onChange={(e) => setPaper(e.target.value as PaperSize)} data-testid="pdf-paper">
              {Object.keys(PAPER_MM).map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
          <div className="prop-row"><span>向き</span>
            <select value={orientation} onChange={(e) => setOrientation(e.target.value as 'landscape' | 'portrait')}>
              <option value="landscape">横</option><option value="portrait">縦</option>
            </select>
          </div>
          <div className="prop-row"><span>縮尺 1:</span>
            <select value={scale} onChange={(e) => setScale(Number(e.target.value))} data-testid="pdf-scale">
              {[...new Set([...COMMON_SCALES, scale, doc.settings.scale])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="prop-row"><span>範囲</span>
            <select value={rangeMode} onChange={(e) => setRangeMode(e.target.value as 'extents' | 'view')}>
              <option value="extents">図面全体</option><option value="view">現在の表示範囲</option>
            </select>
          </div>
          <div className="prop-row"><span>色</span>
            <select value={mono ? 'mono' : 'color'} onChange={(e) => setMono(e.target.value === 'mono')}>
              <option value="mono">白黒</option><option value="color">カラー（白い線は黒）</option>
            </select>
          </div>
          <div className="prop-row"><span>図面名（右下に記入）</span>
            <input className="field-input wide" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="prop-row"><span>出力範囲</span>
            <span>{Math.round(range.maxX - range.minX).toLocaleString()} × {Math.round(range.maxY - range.minY).toLocaleString()} mm → 用紙上 {Math.round((range.maxX - range.minX) / scale)} × {Math.round((range.maxY - range.minY) / scale)} mm</span>
          </div>
          {!fits && (
            <p style={{ color: '#ffb74d' }} data-testid="pdf-warn">
              この縮尺では {paper} に収まりません（はみ出した部分は切れます）。収まる縮尺: 1:{suggested}
              <button style={{ marginLeft: 8 }} onClick={() => setScale(suggested)}>1:{suggested} にする</button>
            </p>
          )}
        </div>
        <div className="modal-actions">
          <button onClick={onClose}>キャンセル</button>
          <button className="btn-primary" onClick={run} data-testid="pdf-run">PDFを出力</button>
        </div>
      </div>
    </div>
  );
};

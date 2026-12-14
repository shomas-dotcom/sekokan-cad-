import type { CadDocument } from '../model/types';
import { importDxf, decodeDxf } from './dxfImport';
import { importDwg } from './dwg';
import { importJww } from './jwwFile';

import { detectCadFormat } from './cadFormat';

export { detectCadFormat };

export interface CadImportResult {
  doc: CadDocument;
  skipped: Record<string, number>;
  /** ログ用の形式名（例「DWG（AC1027）」） */
  label: string;
  notes: string[];
}

/** DXF・DWG・JWW のどれでも読み込む（画面とは独立。Web Worker でも動く） */
export const importCadFile = async (data: ArrayBuffer, title: string): Promise<CadImportResult> => {
  const kind = detectCadFormat(data);
  if (kind === 'jww') {
    const r = await importJww(data, title);
    return { doc: r.doc, skipped: r.skipped, label: `JWW（Jw_cad、縮尺 1/${r.doc.settings.scale}）`, notes: [] };
  }
  if (kind === 'dwg') {
    const r = importDwg(data, title);
    return { doc: r.doc, skipped: r.skipped, label: `DWG（${r.version}）`, notes: r.notes };
  }
  const r = importDxf(decodeDxf(data), title);
  return { doc: r.doc, skipped: r.skipped, label: 'DXF', notes: r.notes };
};

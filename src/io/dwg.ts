import { ACadVersion, DwgReader, DwgWriter, DxfReader, DxfWriter } from '@node-projects/acad-ts';
import type { CadDocument } from '../model/types';
import { exportDxf } from './dxfExport';
import { importDxf, type DxfImportResult } from './dxfImport';

/**
 * DWG（AutoCAD 形式）の読み書き。
 * DWG のバイナリ処理は acad-ts（MIT、ACadSharp の TypeScript 版）が行い、
 * 図面データとの対応は既存の DXF 読み書きを経由する（DXF と同じ図形の扱いになる）。
 *   書出し: CadDocument → DXF（dxfExport）→ acad-ts で DWG に変換
 *   読込  : DWG → acad-ts で DXF に変換 → dxfImport
 */

export type DwgVersion = 'AC1032' | 'AC1027' | 'AC1024';
/** 書き出せる形式。AutoCAD 2007 以降の Unicode 形式のみ（日本語のレイヤー名・文字を崩さないため） */
export const DWG_VERSIONS: { value: DwgVersion; label: string }[] = [
  { value: 'AC1024', label: 'AutoCAD 2010 形式（2010 以降で開けます）' },
  { value: 'AC1027', label: 'AutoCAD 2013 形式（2013 以降）' },
  { value: 'AC1032', label: 'AutoCAD 2018 形式（2018 以降）' },
];
export const DEFAULT_DWG_VERSION: DwgVersion = 'AC1024';

const VERSION_MAP: Record<DwgVersion, ACadVersion> = {
  AC1024: ACadVersion.AC1024,
  AC1027: ACadVersion.AC1027,
  AC1032: ACadVersion.AC1032,
};

export const isDwg = (data: ArrayBuffer | Uint8Array): boolean => {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  return b.length > 6 && String.fromCharCode(...b.subarray(0, 4)) === 'AC10';
};

/** DWG ファイルの版（先頭6文字、例 AC1032） */
export const dwgVersionOf = (data: ArrayBuffer | Uint8Array): string => {
  const b = data instanceof Uint8Array ? data : new Uint8Array(data);
  return String.fromCharCode(...b.subarray(0, 6));
};

export const exportDwg = (doc: CadDocument, version: DwgVersion = DEFAULT_DWG_VERSION): Uint8Array => {
  const acad = DxfReader.readFromStream(new TextEncoder().encode(exportDxf(doc)), () => {});
  acad.header!.version = VERSION_MAP[version];
  return DwgWriter.writeToBuffer(acad);
};

export class DwgReadError extends Error {}

export const importDwg = (data: ArrayBuffer, title = 'DWG取込'): DxfImportResult & { version: string } => {
  if (!isDwg(data)) throw new DwgReadError('DWG ファイルではありません（先頭が AC10xx ではありません）。');
  const version = dwgVersionOf(data);
  let text = '';
  try {
    const acad = DwgReader.readFromStream(data, () => {});
    DxfWriter.writeToStream({ write: (s: string) => { text += s; } }, acad, false);
  } catch (e) {
    throw new DwgReadError(`この DWG（${version}）は読み込めませんでした: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { ...importDxf(text, title), version };
};

import init, { isJwwFile, newJwwDocument, readDocument, toJwwBytes } from './vendor/ezjww/ezjww.js';
import wasmUrl from './vendor/ezjww/ezjww_bg.wasm?url';
import type { CadDocument } from '../model/types';
import { documentToJww, jwwToDocument, type JwwExportReport, type JwwImportResult, type JwwReadDocument, type JwwWriteDocument } from './jww';

/** Jw_cad（JWW）ファイルの読み書き。WASM（ezjww）は初回だけ読み込む */
let ready: Promise<unknown> | null = null;
const ensure = () => (ready ??= init({ module_or_path: wasmUrl }));

export class JwwReadError extends Error {}

export const importJww = async (data: ArrayBuffer, title = 'JWW取込'): Promise<JwwImportResult> => {
  await ensure();
  const bytes = new Uint8Array(data);
  if (!isJwwFile(bytes)) throw new JwwReadError('Jw_cad の JWW ファイルではありません（先頭が JwwData. ではありません）。');
  try {
    return jwwToDocument(readDocument(bytes) as JwwReadDocument, title);
  } catch (e) {
    throw new JwwReadError(`JWW を読み込めませんでした: ${String(e)}`);
  }
};

export const exportJww = async (doc: CadDocument): Promise<{ bytes: Uint8Array; report: JwwExportReport }> => {
  await ensure();
  const { jww, report } = documentToJww(doc, newJwwDocument() as JwwWriteDocument);
  return { bytes: toJwwBytes(jww), report };
};

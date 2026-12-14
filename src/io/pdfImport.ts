import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { EntityDraft } from '../model/types';
import { extractTexts, extractVectors, PT_TO_MM, type PdfOps, type PdfTextItem } from './pdfVectors';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** ブラウザで PDF を開く */
export const openPdf = async (data: ArrayBuffer) => pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
export type PdfDoc = Awaited<ReturnType<typeof openPdf>>;

export interface PdfPageInfo { widthMm: number; heightMm: number }

export const pageInfo = async (pdf: PdfDoc, pageNo: number): Promise<PdfPageInfo> => {
  const page = await pdf.getPage(pageNo);
  const [x0, y0, x1, y1] = page.view;
  return { widthMm: (x1 - x0) * PT_TO_MM, heightMm: (y1 - y0) * PT_TO_MM };
};

/** ページの線・文字を CAD 図形として取り出す */
export const pageToEntities = async (pdf: PdfDoc, pageNo: number, scale: number, withText: boolean): Promise<EntityDraft[]> => {
  const page = await pdf.getPage(pageNo);
  const ops = await page.getOperatorList();
  const origin = { x: page.view[0], y: page.view[1] };
  const drafts = extractVectors(ops.fnArray, ops.argsArray as unknown[][], pdfjs.OPS as unknown as PdfOps, { scale, origin });
  if (withText) {
    const tc = await page.getTextContent();
    drafts.push(...extractTexts(tc.items.filter((i): i is typeof i & PdfTextItem => 'str' in i), { scale, origin }));
  }
  return drafts;
};

/** ページを画像（下図）にする。長辺 maxPx 程度の解像度 */
export const pageToImage = async (pdf: PdfDoc, pageNo: number, maxPx = 4000): Promise<{ dataUrl: string; widthMm: number; heightMm: number }> => {
  const page = await pdf.getPage(pageNo);
  const base = page.getViewport({ scale: 1 });
  const s = Math.min(4, maxPx / Math.max(base.width, base.height));
  const vp = page.getViewport({ scale: s });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(vp.width);
  canvas.height = Math.ceil(vp.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), widthMm: base.width * PT_TO_MM, heightMm: base.height * PT_TO_MM };
};

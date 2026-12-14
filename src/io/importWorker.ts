/// <reference lib="webworker" />
import { importCadFile } from './cadImport';

/** 図面の読込を画面と別のスレッドで行う（大きな DWG でも画面が固まらないように） */
self.onmessage = async (ev: MessageEvent<{ data: ArrayBuffer; title: string }>) => {
  try {
    const res = await importCadFile(ev.data.data, ev.data.title);
    (self as unknown as Worker).postMessage({ ok: true, res });
  } catch (e) {
    (self as unknown as Worker).postMessage({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
